import { prisma } from "@/lib/db";
import { scoreRequest } from "./scoring";

/**
 * Tool definitions for the conversational agent (OpenAI function calling).
 * Each tool maps to a safe, auditable database action.
 */
export const agentToolDefs = [
  {
    type: "function" as const,
    function: {
      name: "search_requests",
      description:
        "Search inbound requests by text, project, relevance band, status, or assignee.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          projectName: { type: "string" },
          relevanceBand: { type: "string", enum: ["HIGH", "MEDIUM", "LOW"] },
          status: { type: "string" },
          assignedToMe: { type: "boolean" },
          limit: { type: "number" },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_request",
      description: "Get full details for a single request including thread summary.",
      parameters: {
        type: "object",
        properties: { requestId: { type: "string" } },
        required: ["requestId"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "summarize_by_relevance",
      description: "Summarize external requests for a time window grouped by relevance.",
      parameters: {
        type: "object",
        properties: {
          days: { type: "number", description: "Lookback window in days (default 7)" },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_team_context",
      description: "Show live context for team members (focus, projects, capacity).",
      parameters: {
        type: "object",
        properties: {
          userName: { type: "string" },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "assign_request",
      description: "Assign a request to a team member by email or name.",
      parameters: {
        type: "object",
        properties: {
          requestId: { type: "string" },
          assigneeEmail: { type: "string" },
          assigneeName: { type: "string" },
        },
        required: ["requestId"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "move_to_project",
      description: "Move a request/thread into a project and optionally notify the owner.",
      parameters: {
        type: "object",
        properties: {
          requestId: { type: "string" },
          projectName: { type: "string" },
          notifyOwner: { type: "boolean" },
        },
        required: ["requestId", "projectName"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "draft_reply",
      description:
        "Draft a reply to an external request. Requires human approval before send.",
      parameters: {
        type: "object",
        properties: {
          requestId: { type: "string" },
          body: { type: "string" },
          channel: { type: "string", enum: ["PORTAL", "EMAIL"] },
        },
        required: ["requestId", "body"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "archive_request",
      description: "Archive or politely decline a low-relevance request.",
      parameters: {
        type: "object",
        properties: {
          requestId: { type: "string" },
          decline: { type: "boolean" },
        },
        required: ["requestId"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "rescore_request",
      description: "Re-run relevance scoring for a request against current team context.",
      parameters: {
        type: "object",
        properties: { requestId: { type: "string" } },
        required: ["requestId"],
      },
    },
  },
];

type ToolCtx = { teamId: string; userId: string };

export async function executeAgentTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolCtx,
): Promise<unknown> {
  switch (name) {
    case "search_requests":
      return searchRequests(args, ctx);
    case "get_request":
      return getRequest(String(args.requestId), ctx.teamId);
    case "summarize_by_relevance":
      return summarizeByRelevance(Number(args.days ?? 7), ctx.teamId);
    case "get_team_context":
      return getTeamContext(ctx.teamId, args.userName as string | undefined);
    case "assign_request":
      return assignRequest(args, ctx);
    case "move_to_project":
      return moveToProject(args, ctx);
    case "draft_reply":
      return draftReply(args, ctx);
    case "archive_request":
      return archiveRequest(args, ctx);
    case "rescore_request":
      return scoreRequest(String(args.requestId));
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

async function searchRequests(args: Record<string, unknown>, ctx: ToolCtx) {
  const limit = Math.min(Number(args.limit ?? 15), 40);
  const where: Record<string, unknown> = { teamId: ctx.teamId };

  if (args.relevanceBand) where.relevanceBand = args.relevanceBand;
  if (args.status) where.status = args.status;
  if (args.assignedToMe) where.assignedUserId = ctx.userId;
  if (args.projectName) {
    where.project = {
      name: { contains: String(args.projectName), mode: "insensitive" },
    };
  }
  if (args.query) {
    where.OR = [
      { subject: { contains: String(args.query), mode: "insensitive" } },
      { body: { contains: String(args.query), mode: "insensitive" } },
      { submitterCompany: { contains: String(args.query), mode: "insensitive" } },
    ];
  }

  const rows = await prisma.request.findMany({
    where,
    take: limit,
    orderBy: [{ relevanceScore: "desc" }, { createdAt: "desc" }],
    include: {
      project: true,
      assignedUser: { select: { id: true, name: true, email: true } },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    subject: r.subject,
    company: r.submitterCompany,
    band: r.relevanceBand,
    score: r.relevanceScore,
    status: r.status,
    project: r.project?.name,
    assignee: r.assignedUser?.name ?? r.assignedUser?.email,
    reason: r.relevanceReason,
    createdAt: r.createdAt,
  }));
}

async function getRequest(requestId: string, teamId: string) {
  const r = await prisma.request.findFirst({
    where: { id: requestId, teamId },
    include: {
      project: true,
      assignedUser: true,
      thread: { include: { messages: { orderBy: { createdAt: "asc" } } } },
      drafts: { orderBy: { createdAt: "desc" }, take: 3 },
      feedback: true,
    },
  });
  if (!r) return { error: "Request not found" };
  return r;
}

async function summarizeByRelevance(days: number, teamId: string) {
  const since = new Date(Date.now() - days * 86400000);
  const rows = await prisma.request.groupBy({
    by: ["relevanceBand"],
    where: { teamId, createdAt: { gte: since } },
    _count: true,
    _avg: { relevanceScore: true },
  });

  const samples = await prisma.request.findMany({
    where: { teamId, createdAt: { gte: since } },
    orderBy: { relevanceScore: "desc" },
    take: 10,
    select: {
      id: true,
      subject: true,
      relevanceBand: true,
      relevanceScore: true,
      submitterCompany: true,
    },
  });

  return { windowDays: days, bands: rows, top: samples };
}

async function getTeamContext(teamId: string, userName?: string) {
  const contexts = await prisma.teamMemberContext.findMany({
    where: {
      teamId,
      ...(userName
        ? { user: { name: { contains: userName, mode: "insensitive" } } }
        : {}),
    },
    include: { user: { select: { name: true, email: true } } },
  });
  return contexts.map((c) => ({
    name: c.user.name,
    email: c.user.email,
    focus: c.currentFocus,
    projects: c.activeProjects,
    keywords: c.keywords,
    capacity: c.capacity,
    syncedAt: c.syncedAt,
  }));
}

async function assignRequest(args: Record<string, unknown>, ctx: ToolCtx) {
  const members = await prisma.teamMember.findMany({
    where: { teamId: ctx.teamId },
    include: { user: true },
  });
  const email = args.assigneeEmail
    ? String(args.assigneeEmail).toLowerCase()
    : undefined;
  const name = args.assigneeName
    ? String(args.assigneeName).toLowerCase()
    : undefined;

  const member = members.find(
    (m) =>
      (email && m.user.email?.toLowerCase() === email) ||
      (name && m.user.name?.toLowerCase().includes(name)),
  );
  if (!member) return { error: "Assignee not found on team" };

  const updated = await prisma.request.updateMany({
    where: { id: String(args.requestId), teamId: ctx.teamId },
    data: { assignedUserId: member.userId, status: "ROUTED" },
  });
  return {
    updated: updated.count,
    assignee: member.user.name ?? member.user.email,
  };
}

async function moveToProject(args: Record<string, unknown>, ctx: ToolCtx) {
  const project = await prisma.project.findFirst({
    where: {
      teamId: ctx.teamId,
      name: { equals: String(args.projectName), mode: "insensitive" },
    },
  });
  if (!project) return { error: `Project “${args.projectName}” not found` };

  const req = await prisma.request.findFirst({
    where: { id: String(args.requestId), teamId: ctx.teamId },
  });
  if (!req) return { error: "Request not found" };

  await prisma.request.update({
    where: { id: req.id },
    data: { projectId: project.id },
  });
  if (req.threadId) {
    await prisma.messageThread.update({
      where: { id: req.threadId },
      data: { projectId: project.id },
    });
  }

  // notifyOwner is recorded as a system message — outbound send still needs approval
  if (args.notifyOwner && req.threadId) {
    await prisma.threadMessage.create({
      data: {
        threadId: req.threadId,
        role: "SYSTEM",
        authorName: "Context Agent",
        body: `Moved to project “${project.name}”. Owner notification queued (approval required before outbound send).`,
      },
    });
  }

  return { project: project.name, requestId: req.id };
}

async function draftReply(args: Record<string, unknown>, ctx: ToolCtx) {
  const req = await prisma.request.findFirst({
    where: { id: String(args.requestId), teamId: ctx.teamId },
  });
  if (!req) return { error: "Request not found" };

  const draft = await prisma.draftReply.create({
    data: {
      requestId: req.id,
      authorId: ctx.userId,
      body: String(args.body),
      channel: args.channel === "EMAIL" ? "EMAIL" : "PORTAL",
      status: "PENDING_APPROVAL",
    },
  });

  return {
    draftId: draft.id,
    status: draft.status,
    note: "Draft saved. Human approval required before any outbound message is sent.",
  };
}

async function archiveRequest(args: Record<string, unknown>, ctx: ToolCtx) {
  const status = args.decline ? "DECLINED" : "ARCHIVED";
  const updated = await prisma.request.updateMany({
    where: { id: String(args.requestId), teamId: ctx.teamId },
    data: { status },
  });
  return { updated: updated.count, status };
}
