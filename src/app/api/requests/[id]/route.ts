import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getUserTeam } from "@/lib/session";

export async function GET(
  _req: Request,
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
  const request = await prisma.request.findFirst({
    where: { id, teamId: membership.teamId },
    include: {
      project: true,
      assignedUser: true,
      thread: { include: { messages: { orderBy: { createdAt: "asc" } } } },
      drafts: { orderBy: { createdAt: "desc" } },
      feedback: true,
    },
  });

  if (!request) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json(request);
}
