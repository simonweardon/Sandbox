import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { IntakeForm } from "@/components/intake-form";
import { Layers3 } from "lucide-react";
import Link from "next/link";

export default async function IntakePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const team = await prisma.team.findUnique({ where: { slug } });
  if (!team) notFound();

  return (
    <main className="relative min-h-screen px-4 py-12 sm:px-6">
      <div className="pointer-events-none absolute inset-0 grid-fade opacity-40" />
      <div className="relative z-10 mx-auto max-w-2xl">
        <Link href="/" className="mb-10 flex items-center justify-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-400/15 ring-1 ring-sky-400/30">
            <Layers3 className="h-3.5 w-3.5 text-sky-300" />
          </div>
          <span className="font-display text-lg font-semibold">Context</span>
        </Link>

        <div className="mb-8 text-center">
          <p className="text-sm uppercase tracking-wider text-zinc-500">
            Request portal
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-white sm:text-4xl">
            {team.name}
          </h1>
          {team.description && (
            <p className="mx-auto mt-3 max-w-md text-sm text-zinc-400">
              {team.description}
            </p>
          )}
        </div>

        <IntakeForm
          slug={team.slug}
          teamName={team.name}
          allowedDomains={team.allowedDomains}
        />
      </div>
    </main>
  );
}
