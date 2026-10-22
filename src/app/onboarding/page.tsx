import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { nanoid } from "nanoid";

export default async function OnboardingPage() {
  const session = await requireUser();
  const existing = await prisma.teamMember.findFirst({
    where: { userId: session.user.id },
  });
  if (existing) redirect("/inbox");

  async function createTeam(formData: FormData) {
    "use server";
    const session = await requireUser();
    const name = String(formData.get("name") || "My Team").trim();
    const slugBase =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "team";
    const slug = `${slugBase}-${nanoid(6)}`;

    const team = await prisma.team.create({
      data: {
        name,
        slug,
        members: {
          create: {
            userId: session.user.id,
            role: "OWNER",
            title: "Owner",
          },
        },
        integrations: {
          create: [{ provider: "manual", enabled: true, config: {} }],
        },
      },
    });

    await prisma.teamMemberContext.create({
      data: {
        teamId: team.id,
        userId: session.user.id,
        currentFocus: "Getting started with Context",
        activeProjects: [],
        keywords: [],
        capacity: 0.8,
      },
    });

    redirect("/inbox");
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <form action={createTeam} className="panel w-full max-w-md space-y-4 p-8">
        <h1 className="font-display text-2xl font-semibold">Create your team</h1>
        <p className="text-sm text-zinc-400">
          You’ll get a public intake portal and an agent-first inbox.
        </p>
        <label className="block text-xs text-zinc-400">
          Team name
          <input
            name="name"
            required
            defaultValue="My Team"
            className="mt-1 flex h-10 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm"
          />
        </label>
        <button
          type="submit"
          className="flex h-10 w-full items-center justify-center rounded-lg bg-sky-500 text-sm font-semibold text-white hover:bg-sky-400"
        >
          Continue
        </button>
      </form>
    </main>
  );
}
