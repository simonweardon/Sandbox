import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";

export async function requireUser() {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");
  return session;
}

export async function getUserTeam(userId: string) {
  const membership = await prisma.teamMember.findFirst({
    where: { userId },
    include: {
      team: true,
      user: true,
    },
    orderBy: { createdAt: "asc" },
  });
  return membership;
}

export async function requireTeam() {
  const session = await requireUser();
  const membership = await getUserTeam(session.user.id);
  if (!membership) redirect("/onboarding");
  return { session, membership, team: membership.team };
}
