import Link from "next/link";
import { ArrowRight, Bot, Filter, Layers3, Shield } from "lucide-react";

export default function HomePage() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 grid-fade opacity-60" />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-400/15 ring-1 ring-sky-400/30">
            <Layers3 className="h-4 w-4 text-sky-300" />
          </div>
          <span className="font-display text-xl font-semibold tracking-tight">
            Context
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/intake/surface"
            className="hidden text-sm text-zinc-400 transition hover:text-zinc-100 sm:inline"
          >
            Public intake demo
          </Link>
          <Link
            href="/sign-in"
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-400"
          >
            Open app
          </Link>
        </div>
      </header>

      <section className="relative z-10 mx-auto flex max-w-6xl flex-col gap-10 px-6 pb-24 pt-16 md:pt-24">
        <div className="max-w-3xl animate-rise">
          <p className="mb-4 font-display text-5xl font-semibold tracking-tight text-white sm:text-6xl md:text-7xl">
            Context
          </p>
          <h1 className="max-w-2xl text-2xl font-medium leading-snug text-zinc-200 sm:text-3xl">
            An AI-powered alternative to email for teams that refuse shared inboxes.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            Externals never get an email address. They submit through a controlled
            portal. Live knowledge of what each person is working on filters,
            scores, and routes every request — then you manage it by talking to an
            agent.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/sign-in"
              className="animate-glow inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-sky-400"
            >
              Enter Context
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/intake/surface"
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-5 py-3 text-sm font-medium text-zinc-200 transition hover:bg-white/10"
            >
              Try intake portal
            </Link>
          </div>
        </div>

        <div className="grid gap-4 animate-rise-delay md:grid-cols-3">
          {[
            {
              icon: Shield,
              title: "No exposed inboxes",
              body: "Public intake only. Outbound email is opt-in and always approval-gated.",
            },
            {
              icon: Filter,
              title: "Relevance routing",
              body: "Scores against calendar, Linear, and manual focus — high, medium, or archive.",
            },
            {
              icon: Bot,
              title: "Agent-first workflow",
              body: "Search, summarize, draft, reassign, and regroup by talking — not folders.",
            },
          ].map((f) => (
            <div key={f.title} className="panel p-5">
              <f.icon className="mb-3 h-5 w-5 text-sky-300" />
              <h2 className="font-display text-lg font-semibold text-zinc-100">
                {f.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                {f.body}
              </p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
