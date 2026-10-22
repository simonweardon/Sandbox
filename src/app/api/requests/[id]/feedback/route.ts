import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getUserTeam } from "@/lib/session";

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
  const request = await prisma.request.findFirst({
    where: { id, teamId: membership.teamId },
  });
  if (!request) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await req.json();
  const relevant = Boolean(body.relevant);
  const note = body.note ? String(body.note) : null;

  const feedback = await prisma.relevanceFeedback.upsert({
    where: {
      requestId_userId: { requestId: id, userId: session.user.id },
    },
    create: {
      requestId: id,
      userId: session.user.id,
      relevant,
      note,
    },
    update: { relevant, note },
  });

  return NextResponse.json({ ok: true, feedback });
}
