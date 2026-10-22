import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getUserTeam } from "@/lib/session";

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
  const currentFocus = String(body.currentFocus ?? "");
  const activeProjects = Array.isArray(body.activeProjects)
    ? body.activeProjects.map(String)
    : String(body.activeProjects ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  const keywords = Array.isArray(body.keywords)
    ? body.keywords.map(String)
    : String(body.keywords ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  const capacity = Math.min(1, Math.max(0, Number(body.capacity ?? 0.7)));

  const ctx = await prisma.teamMemberContext.upsert({
    where: {
      teamId_userId: {
        teamId: membership.teamId,
        userId: session.user.id,
      },
    },
    create: {
      teamId: membership.teamId,
      userId: session.user.id,
      currentFocus,
      activeProjects,
      keywords,
      capacity,
      syncedAt: new Date(),
    },
    update: {
      currentFocus,
      activeProjects,
      keywords,
      capacity,
      syncedAt: new Date(),
    },
  });

  return NextResponse.json({ ok: true, context: ctx });
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const membership = await getUserTeam(session.user.id);
  if (!membership) {
    return NextResponse.json({ error: "No team" }, { status: 400 });
  }

  const ctx = await prisma.teamMemberContext.findUnique({
    where: {
      teamId_userId: {
        teamId: membership.teamId,
        userId: session.user.id,
      },
    },
  });
  return NextResponse.json({ context: ctx });
}
