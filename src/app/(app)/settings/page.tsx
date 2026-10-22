import { requireTeam } from "@/lib/session";
import { prisma } from "@/lib/db";
import Link from "next/link";

export default async function SettingsPage() {
  const { team, session } = await requireTeam();

  const projects = await prisma.project.findMany({
    where: { teamId: team.id },
    orderBy: { name: "asc" },
  });

  const members = await prisma.teamMember.findMany({
    where: { teamId: team.id },
    include: { user: true },
  });

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-8 sm:px-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          Settings
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Team setup, projects, and intake.
        </p>
      </div>

      <section className="panel p-5">
        <h2 className="font-display text-lg font-semibold">Team</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-zinc-500">Name</dt>
            <dd className="text-zinc-200">{team.name}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-zinc-500">Slug</dt>
            <dd className="font-mono text-zinc-200">{team.slug}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-zinc-500">Intake URL</dt>
            <dd>
              <Link
                href={`/intake/${team.slug}`}
                className="text-sky-300 hover:underline"
              >
                /intake/{team.slug}
              </Link>
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-zinc-500">Signed in</dt>
            <dd className="text-zinc-200">
              {session.user.name} ({session.user.email})
            </dd>
          </div>
        </dl>
      </section>

      <section className="panel p-5">
        <h2 className="font-display text-lg font-semibold">Members</h2>
        <ul className="mt-3 space-y-2">
          {members.map((m) => (
            <li
              key={m.id}
              className="flex items-center justify-between text-sm"
            >
              <span className="text-zinc-200">
                {m.user.name}{" "}
                <span className="text-zinc-500">{m.title}</span>
              </span>
              <span className="text-xs uppercase text-zinc-500">{m.role}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel p-5">
        <h2 className="font-display text-lg font-semibold">Projects</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Requests cluster into these — never traditional folders.
        </p>
        <ul className="mt-4 space-y-2">
          {projects.map((p) => (
            <li key={p.id} className="flex items-start gap-3 text-sm">
              <span
                className="mt-1 h-2.5 w-2.5 rounded-full"
                style={{ background: p.color }}
              />
              <div>
                <div className="font-medium text-zinc-100">{p.name}</div>
                <div className="text-zinc-500">{p.description}</div>
                <div className="mt-1 text-xs text-zinc-600">
                  {p.keywords.join(" · ")}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel p-5 text-sm text-zinc-400">
        <h2 className="font-display text-lg font-semibold text-zinc-100">
          Extending integrations
        </h2>
        <p className="mt-2 leading-relaxed">
          Implement the <code className="text-sky-300">ContextSource</code>{" "}
          interface in <code className="text-zinc-300">src/lib/integrations/</code>{" "}
          and register it in{" "}
          <code className="text-zinc-300">registry.ts</code>. Jira, Notion, and
          Slack can plug in without rewriting scoring or the agent.
        </p>
      </section>
    </div>
  );
}
