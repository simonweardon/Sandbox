import { z } from "zod";
import OpenAI from "openai";
import { prisma } from "@/lib/db";
import type { RelevanceBand, RequestStatus } from "@prisma/client";

export const ScoreSchema = z.object({
  relevanceScore: z.number().min(0).max(1),
  urgencyScore: z.number().min(0).max(1),
  valueScore: z.number().min(0).max(1),
  capacityFitScore: z.number().min(0).max(1),
  relevanceBand: z.enum(["HIGH", "MEDIUM", "LOW"]),
  reason: z.string(),
  suggestedProjectName: z.string().nullable(),
  suggestedAssigneeEmail: z.string().nullable(),
});

export type ScoreResult = z.infer<typeof ScoreSchema>;

/**
 * Score an inbound request against live team context.
 * Uses OpenAI structured outputs when OPENAI_API_KEY is set;
 * otherwise a transparent keyword heuristic so the MVP works offline.
 */
export async function scoreRequest(requestId: string): Promise<ScoreResult> {
  const request = await prisma.request.findUniqueOrThrow({
    where: { id: requestId },
    include: {
      team: {
        include: {
          projects: { where: { active: true } },
          contexts: { include: { user: true } },
          members: { include: { user: true } },
        },
      },
    },
  });

  // Incorporate prior feedback into prompt / heuristic weights
  const feedback = await prisma.relevanceFeedback.findMany({
    where: { request: { teamId: request.teamId } },
    take: 40,
    orderBy: { createdAt: "desc" },
    include: { request: true },
  });

  const contextBlock = request.team.contexts.map((c) => ({
    name: c.user.name,
    email: c.user.email,
    focus: c.currentFocus,
    projects: c.activeProjects,
    keywords: c.keywords,
    capacity: c.capacity,
  }));

  const projectBlock = request.team.projects.map((p) => ({
    name: p.name,
    description: p.description,
    keywords: p.keywords,
  }));

  let score: ScoreResult;

  if (process.env.OPENAI_API_KEY) {
    score = await scoreWithOpenAI({
      subject: request.subject,
      body: request.body,
      submitterCompany: request.submitterCompany,
      contextBlock,
      projectBlock,
      feedback: feedback.map((f) => ({
        subject: f.request.subject,
        relevant: f.relevant,
        note: f.note,
      })),
    });
  } else {
    score = scoreHeuristic({
      subject: request.subject,
      body: request.body,
      contextBlock,
      projectBlock,
      feedback,
    });
  }

  const project = score.suggestedProjectName
    ? request.team.projects.find(
        (p) =>
          p.name.toLowerCase() === score.suggestedProjectName!.toLowerCase(),
      )
    : undefined;

  const assignee = score.suggestedAssigneeEmail
    ? request.team.members.find(
        (m) =>
          m.user.email?.toLowerCase() ===
          score.suggestedAssigneeEmail!.toLowerCase(),
      )
    : undefined;

  const status: RequestStatus =
    score.relevanceBand === "HIGH"
      ? "ROUTED"
      : score.relevanceBand === "MEDIUM"
        ? "HOLDING"
        : "ARCHIVED";

  const band: RelevanceBand = score.relevanceBand;

  // Ensure thread exists with AI summary
  let threadId = request.threadId;
  if (!threadId) {
    const thread = await prisma.messageThread.create({
      data: {
        teamId: request.teamId,
        projectId: project?.id,
        title: request.subject,
        summary: score.reason,
        messages: {
          create: {
            role: "EXTERNAL",
            authorName: request.submitterName,
            authorEmail: request.submitterEmail,
            body: request.body,
          },
        },
      },
    });
    threadId = thread.id;
  } else {
    await prisma.messageThread.update({
      where: { id: threadId },
      data: {
        summary: score.reason,
        projectId: project?.id ?? undefined,
      },
    });
  }

  await prisma.request.update({
    where: { id: requestId },
    data: {
      relevanceScore: score.relevanceScore,
      urgencyScore: score.urgencyScore,
      valueScore: score.valueScore,
      capacityFitScore: score.capacityFitScore,
      relevanceBand: band,
      relevanceReason: score.reason,
      scoringPayload: score as object,
      projectId: project?.id,
      assignedUserId: assignee?.userId,
      status,
      threadId,
    },
  });

  return score;
}

async function scoreWithOpenAI(input: {
  subject: string;
  body: string;
  submitterCompany: string | null;
  contextBlock: unknown;
  projectBlock: unknown;
  feedback: unknown;
}): Promise<ScoreResult> {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const completion = await client.chat.completions.create({
    model,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: `You are Context's relevance scoring engine for an AI-powered alternative to email.
Score inbound external requests against live team context.
Return JSON matching:
{
  "relevanceScore": 0-1,
  "urgencyScore": 0-1,
  "valueScore": 0-1,
  "capacityFitScore": 0-1,
  "relevanceBand": "HIGH" | "MEDIUM" | "LOW",
  "reason": "string",
  "suggestedProjectName": string | null,
  "suggestedAssigneeEmail": string | null
}
HIGH (≥0.7 relevance + ownership match), MEDIUM (0.4–0.7), LOW (<0.4).
Prefer routing to people with capacity > 0.4 when possible.
Use past feedback to calibrate what the team considers relevant.`,
      },
      {
        role: "user",
        content: JSON.stringify({
          request: {
            subject: input.subject,
            body: input.body,
            company: input.submitterCompany,
          },
          teamContext: input.contextBlock,
          projects: input.projectBlock,
          recentFeedback: input.feedback,
        }),
      },
    ],
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";
  const parsed = ScoreSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    return scoreHeuristic({
      subject: input.subject,
      body: input.body,
      contextBlock: input.contextBlock as HeuristicCtx[],
      projectBlock: input.projectBlock as HeuristicProject[],
      feedback: [],
    });
  }
  return parsed.data;
}

type HeuristicCtx = {
  name: string | null;
  email: string | null;
  focus: string | null;
  projects: string[];
  keywords: string[];
  capacity: number;
};

type HeuristicProject = {
  name: string;
  description: string | null;
  keywords: string[];
};

function scoreHeuristic(input: {
  subject: string;
  body: string;
  contextBlock: HeuristicCtx[];
  projectBlock: HeuristicProject[];
  feedback: Array<{ relevant: boolean }>;
}): ScoreResult {
  const text = `${input.subject} ${input.body}`.toLowerCase();
  const tokens = new Set(
    text
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 3),
  );

  let bestProject: HeuristicProject | null = null;
  let bestProjectHits = 0;
  for (const p of input.projectBlock) {
    const keys = [p.name, ...(p.keywords ?? []), p.description ?? ""]
      .join(" ")
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 3);
    const hits = keys.filter((k) => tokens.has(k) || text.includes(k.toLowerCase())).length;
    if (hits > bestProjectHits) {
      bestProjectHits = hits;
      bestProject = p;
    }
  }

  let bestPerson: HeuristicCtx | null = null;
  let bestPersonHits = 0;
  for (const c of input.contextBlock) {
    const keys = [
      ...(c.keywords ?? []),
      ...(c.projects ?? []),
      c.focus ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .split(/\W+/)
      .filter((t) => t.length > 3);
    const hits = keys.filter((k) => tokens.has(k) || text.includes(k)).length;
    const adjusted = hits * (0.5 + c.capacity * 0.5);
    if (adjusted > bestPersonHits) {
      bestPersonHits = adjusted;
      bestPerson = c;
    }
  }

  const urgent =
    /urgent|asap|immediately|critical|blocker|today|deadline/.test(text);
  const valuable =
    /partnership|enterprise|revenue|fundrais|customer|contract|security/.test(
      text,
    );

  const feedbackBoost =
    input.feedback.length > 0
      ? input.feedback.filter((f) => f.relevant).length /
          input.feedback.length -
        0.5
      : 0;

  const relevanceScore = Math.min(
    1,
    0.15 +
      bestProjectHits * 0.12 +
      bestPersonHits * 0.1 +
      (valuable ? 0.15 : 0) +
      feedbackBoost * 0.1,
  );

  const urgencyScore = urgent ? 0.85 : 0.35;
  const valueScore = valuable ? 0.8 : 0.4;
  const capacityFitScore = bestPerson?.capacity ?? 0.5;

  const relevanceBand =
    relevanceScore >= 0.65
      ? "HIGH"
      : relevanceScore >= 0.4
        ? "MEDIUM"
        : "LOW";

  return {
    relevanceScore: round(relevanceScore),
    urgencyScore: round(urgencyScore),
    valueScore: round(valueScore),
    capacityFitScore: round(capacityFitScore),
    relevanceBand,
    reason: buildReason(relevanceBand, bestProject, bestPerson, bestProjectHits),
    suggestedProjectName: bestProject?.name ?? null,
    suggestedAssigneeEmail: bestPerson?.email ?? null,
  };
}

function buildReason(
  band: string,
  project: HeuristicProject | null,
  person: HeuristicCtx | null,
  hits: number,
) {
  if (band === "HIGH") {
    return `Strong match${project ? ` to project “${project.name}”` : ""}${
      person ? ` — routing toward ${person.name ?? person.email}` : ""
    } (${hits} context hits).`;
  }
  if (band === "MEDIUM") {
    return `Partial overlap with team work${
      project ? ` (possible: ${project.name})` : ""
    }. Holding for digest / agent review.`;
  }
  return "Low overlap with current projects and member focus. Auto-archived; feedback can revive scoring.";
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}
