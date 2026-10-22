import Link from "next/link";
import { requireTeam } from "@/lib/session";
import { prisma } from "@/lib/db";
import { InboxViews } from "@/components/inbox-views";
import { ExternalLink } from "lucide-react";

export default async function InboxPage() {
  const { team } = await requireTeam();

  const requests = await prisma.request.findMany({
    where: { teamId: team.id },
    orderBy: [{ relevanceScore: "desc" }, { createdAt: "desc" }],
    include: {
      project: { select: { id: true, name: true, color: true } },
      assignedUser: { select: { id: true, name: true } },
    },
  });

  const highCount = requests.filter((r) => r.relevanceBand === "HIGH").length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white">
            Inbox
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Grouped by project and relevance — no folders.{" "}
            <span className="text-emerald-400">{highCount} high</span> need
            attention.
          </p>
        </div>
        <Link
          href={`/intake/${team.slug}`}
          target="_blank"
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-300 hover:bg-white/10"
        >
          Intake portal
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      <InboxViews
        requests={requests.map((r) => ({
          ...r,
          createdAt: r.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
