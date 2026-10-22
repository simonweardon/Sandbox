import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getUserTeam } from "@/lib/session";
import { syncTeamContext } from "@/lib/integrations/sync";

export async function POST() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const membership = await getUserTeam(session.user.id);
  if (!membership) {
    return NextResponse.json({ error: "No team" }, { status: 400 });
  }

  const results = await syncTeamContext(membership.teamId);
  return NextResponse.json({
    ok: true,
    results: results.map((r) => ({
      provider: r.provider,
      count: r.snippets.length,
      error: r.error,
      syncedAt: r.syncedAt,
    })),
  });
}
