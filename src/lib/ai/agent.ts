import OpenAI from "openai";
import { prisma } from "@/lib/db";
import { agentToolDefs, executeAgentTool } from "./agent-tools";

/**
 * Conversational agent loop with tool use.
 * Falls back to a deterministic tool-router when OPENAI_API_KEY is unset.
 */
export async function runAgentTurn(input: {
  conversationId: string;
  teamId: string;
  userId: string;
  message: string;
}) {
  const { conversationId, teamId, userId, message } = input;

  await prisma.agentMessage.create({
    data: {
      conversationId,
      role: "USER",
      content: message,
    },
  });

  const history = await prisma.agentMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    take: 40,
  });

  if (!process.env.OPENAI_API_KEY) {
    const reply = await runHeuristicAgent(message, { teamId, userId });
    await prisma.agentMessage.create({
      data: { conversationId, role: "ASSISTANT", content: reply },
    });
    await prisma.agentConversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date(), title: message.slice(0, 80) },
    });
    return reply;
  }

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: `You are Context, an AI agent that replaces traditional email folders for a team.
You help users triage external requests using live team context.
You have tools to search, summarize, draft replies, reassign, archive, and regroup by project.
Never send outbound messages yourself — drafts always require human approval.
Be concise, actionable, and cite request IDs when referring to items.`,
    },
    ...history.map((m) => {
      if (m.role === "USER") {
        return { role: "user" as const, content: m.content };
      }
      if (m.role === "ASSISTANT") {
        return { role: "assistant" as const, content: m.content };
      }
      return {
        role: "assistant" as const,
        content: m.content,
      };
    }),
  ];

  let reply = "";
  for (let step = 0; step < 5; step++) {
    const completion = await client.chat.completions.create({
      model,
      messages,
      tools: agentToolDefs,
      tool_choice: "auto",
    });

    const choice = completion.choices[0];
    const msg = choice.message;

    if (msg.tool_calls?.length) {
      messages.push({
        role: "assistant",
        content: msg.content,
        tool_calls: msg.tool_calls,
      });

      for (const call of msg.tool_calls) {
        if (call.type !== "function") continue;
        const args = JSON.parse(call.function.arguments || "{}") as Record<
          string,
          unknown
        >;
        const result = await executeAgentTool(call.function.name, args, {
          teamId,
          userId,
        });
        await prisma.agentMessage.create({
          data: {
            conversationId,
            role: "TOOL",
            content: JSON.stringify(result).slice(0, 8000),
            toolCalls: JSON.parse(JSON.stringify(call)),
            toolResults: JSON.parse(JSON.stringify(result)),
          },
        });
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(result).slice(0, 8000),
        });
      }
      continue;
    }

    reply = msg.content ?? "Done.";
    break;
  }

  if (!reply) reply = "I finished the requested actions.";

  await prisma.agentMessage.create({
    data: { conversationId, role: "ASSISTANT", content: reply },
  });
  await prisma.agentConversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date(), title: message.slice(0, 80) },
  });

  return reply;
}

/** Offline demo agent — pattern-matches common intents to tools */
async function runHeuristicAgent(
  message: string,
  ctx: { teamId: string; userId: string },
) {
  const lower = message.toLowerCase();

  if (/waiting on me|assigned to me|my queue|match(es)? my/.test(lower)) {
    const rows = await executeAgentTool(
      "search_requests",
      { assignedToMe: true, limit: 10 },
      ctx,
    );
    return formatList(
      "Here’s what’s waiting on you:",
      rows as Array<Record<string, unknown>>,
    );
  }

  if (/this week|summarize|by relevance/.test(lower)) {
    const summary = (await executeAgentTool(
      "summarize_by_relevance",
      { days: 7 },
      ctx,
    )) as {
      bands: Array<{ relevanceBand: string | null; _count: number }>;
      top: Array<{ subject: string; relevanceBand: string | null; id: string }>;
    };
    const lines = summary.bands.map(
      (b) => `• ${b.relevanceBand ?? "UNSCORED"}: ${b._count}`,
    );
    const top = summary.top
      .slice(0, 5)
      .map((t) => `  – [${t.relevanceBand}] ${t.subject} (\`${t.id.slice(0, 8)}\`)`)
      .join("\n");
    return `External requests this week by relevance:\n${lines.join("\n")}\n\nTop items:\n${top}`;
  }

  if (/context|working on|capacity|focus/.test(lower)) {
    const contexts = (await executeAgentTool(
      "get_team_context",
      {},
      ctx,
    )) as Array<{
      name: string | null;
      focus: string | null;
      capacity: number;
      projects: string[];
    }>;
    return (
      "Live team context:\n" +
      contexts
        .map(
          (c) =>
            `• **${c.name ?? "Member"}** (capacity ${(c.capacity * 100).toFixed(0)}%)\n  Focus: ${c.focus ?? "—"}\n  Projects: ${c.projects.join(", ") || "—"}`,
        )
        .join("\n")
    );
  }

  if (/draft/.test(lower)) {
    const search = (await executeAgentTool(
      "search_requests",
      { query: message.replace(/draft.*?(to|for|about)?/i, "").trim(), limit: 3 },
      ctx,
    )) as Array<{ id: string; subject: string; company: string | null }>;
    if (!search.length) {
      return "I couldn’t find a matching request to draft against. Try naming the company or subject.";
    }
    const target = search[0];
    const body = `Hi — thanks for reaching out about “${target.subject}”. We’re reviewing this against our current priorities and will follow up shortly.`;
    const draft = (await executeAgentTool(
      "draft_reply",
      { requestId: target.id, body, channel: "PORTAL" },
      ctx,
    )) as { draftId?: string; note?: string };
    return `Drafted a reply for **${target.subject}**${target.company ? ` (${target.company})` : ""}.\n\n> ${body}\n\n${draft.note ?? ""} Draft id: \`${draft.draftId}\``;
  }

  // Default: search by free text
  const projectMatch = message.match(
    /(?:project|relevant to|about)\s+[“"]?([^”"?.]+)/i,
  );
  const rows = (await executeAgentTool(
    "search_requests",
    {
      query: message,
      projectName: projectMatch?.[1]?.trim(),
      limit: 10,
    },
    ctx,
  )) as Array<Record<string, unknown>>;

  if (!rows.length) {
    return "No matching requests. Try asking for team context, this week’s summary, or what’s waiting on you.";
  }
  return formatList("Here’s what I found:", rows);
}

function formatList(title: string, rows: Array<Record<string, unknown>>) {
  if (!rows.length) return `${title}\n(none)`;
  const lines = rows.map((r) => {
    const id = String(r.id ?? "").slice(0, 8);
    return `• [${r.band ?? "?"}] ${r.subject} — ${r.company ?? "—"} · ${r.project ?? "ungrouped"} · score ${r.score ?? "—"}\n  \`${id}\` · ${r.assignee ?? "unassigned"}`;
  });
  return `${title}\n${lines.join("\n")}`;
}
