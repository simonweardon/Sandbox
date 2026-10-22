import { requireTeam } from "@/lib/session";
import { AppShell } from "@/components/app-shell";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session, team } = await requireTeam();

  return (
    <AppShell userName={session.user.name} teamName={team.name}>
      {children}
    </AppShell>
  );
}
