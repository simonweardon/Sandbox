import { requireTeam } from "@/lib/session";
import { prisma } from "@/lib/db";
import { ContextPanel } from "@/components/context-panel";
import { listContextSources } from "@/lib/integrations/registry";

export default async function ContextPage() {
  const { session, team } = await requireTeam();

  const members = await prisma.teamMemberContext.findMany({
    where: { teamId: team.id },
    include: { user: { select: { name: true, email: true } } },
    orderBy: { updatedAt: "desc" },
  });

  const mine = members.find((m) => m.userId === session.user.id) ?? null;

  return (
    <ContextPanel
      providers={listContextSources().map((s) => ({
        id: s.id,
        displayName: s.displayName,
        description: s.description,
      }))}
      myContext={
        mine
          ? {
              ...mine,
              syncedAt: mine.syncedAt.toISOString(),
            }
          : null
      }
      members={members.map((m) => ({
        ...m,
        syncedAt: m.syncedAt.toISOString(),
      }))}
    />
  );
}
