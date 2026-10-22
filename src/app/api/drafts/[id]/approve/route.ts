import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getUserTeam } from "@/lib/session";

/**
 * Human approval gate — required before any outbound message.
 * EMAIL channel is recorded but not auto-sent in MVP (no SMTP).
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const membership = await getUserTeam(session.user.id);
  if (!membership) {
    return NextResponse.json({ error: "No team" }, { status: 400 });
  }

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const reject = Boolean(body.reject);

  const draft = await prisma.draftReply.findFirst({
    where: { id, request: { teamId: membership.teamId } },
    include: { request: true },
  });
  if (!draft) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (reject) {
    const updated = await prisma.draftReply.update({
      where: { id },
      data: { status: "REJECTED" },
    });
    return NextResponse.json({ ok: true, draft: updated });
  }

  const updated = await prisma.draftReply.update({
    where: { id },
    data: {
      status: "SENT",
      approvedAt: new Date(),
      sentAt: new Date(),
    },
  });

  if (draft.request.threadId) {
    await prisma.threadMessage.create({
      data: {
        threadId: draft.request.threadId,
        role: "INTERNAL",
        authorName: session.user.name ?? "Team",
        authorEmail: session.user.email,
        body: draft.body,
        metadata: {
          channel: draft.channel,
          draftId: draft.id,
          approvedBy: session.user.id,
        },
      },
    });
  }

  await prisma.request.update({
    where: { id: draft.requestId },
    data: { status: "IN_PROGRESS" },
  });

  return NextResponse.json({
    ok: true,
    draft: updated,
    note:
      draft.channel === "EMAIL"
        ? "Approved. Email delivery is opt-in — wire SMTP/provider to actually send."
        : "Approved and posted to the portal thread.",
  });
}
