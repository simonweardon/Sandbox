import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getUserTeam } from "@/lib/session";
import { runAgentTurn } from "@/lib/ai/agent";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const membership = await getUserTeam(session.user.id);
  if (!membership) {
    return NextResponse.json({ error: "No team" }, { status: 400 });
  }

  const body = await req.json();
  const message = String(body.message ?? "").trim();
  if (!message) {
    return NextResponse.json({ error: "Empty message" }, { status: 400 });
  }

  let conversationId = body.conversationId as string | undefined;
  if (!conversationId) {
    const conv = await prisma.agentConversation.create({
      data: {
        teamId: membership.teamId,
        userId: session.user.id,
        title: message.slice(0, 80),
      },
    });
    conversationId = conv.id;
  } else {
    const owned = await prisma.agentConversation.findFirst({
      where: {
        id: conversationId,
        userId: session.user.id,
        teamId: membership.teamId,
      },
    });
    if (!owned) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }
  }

  const reply = await runAgentTurn({
    conversationId,
    teamId: membership.teamId,
    userId: session.user.id,
    message,
  });

  return NextResponse.json({ conversationId, reply });
}
