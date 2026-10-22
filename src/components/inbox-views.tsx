"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { bandColor, formatRelative } from "@/lib/utils";
import { cn } from "@/lib/utils";

export type InboxRequest = {
  id: string;
  subject: string;
  submitterName: string;
  submitterCompany: string | null;
  relevanceBand: string | null;
  relevanceScore: number | null;
  status: string;
  relevanceReason: string | null;
  createdAt: string;
  project: { id: string; name: string; color: string } | null;
  assignedUser: { id: string; name: string | null } | null;
};

const views = [
  { id: "attention", label: "Needs Attention" },
  { id: "project", label: "By Project" },
  { id: "person", label: "By Person" },
  { id: "low", label: "Low Relevance" },
] as const;

type ViewId = (typeof views)[number]["id"];

export function InboxViews({ requests }: { requests: InboxRequest[] }) {
  const [view, setView] = useState<ViewId>("attention");

  const grouped = useMemo(() => {
    if (view === "attention") {
      const high = requests.filter((r) => r.relevanceBand === "HIGH");
      const medium = requests.filter((r) => r.relevanceBand === "MEDIUM");
      return [
        { key: "High relevance", items: high },
        { key: "Holding / digest", items: medium },
      ].filter((g) => g.items.length);
    }
    if (view === "low") {
      return [
        {
          key: "Low / archived",
          items: requests.filter(
            (r) =>
              r.relevanceBand === "LOW" ||
              r.status === "ARCHIVED" ||
              r.status === "DECLINED",
          ),
        },
      ];
    }
    if (view === "person") {
      const map = new Map<string, InboxRequest[]>();
      for (const r of requests) {
        const key = r.assignedUser?.name ?? "Unassigned";
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(r);
      }
      return Array.from(map.entries()).map(([key, items]) => ({ key, items }));
    }
    // by project
    const map = new Map<string, InboxRequest[]>();
    for (const r of requests) {
      const key = r.project?.name ?? "Ungrouped";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return Array.from(map.entries()).map(([key, items]) => ({ key, items }));
  }, [requests, view]);

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-2">
        {views.map((v) => (
          <button
            key={v.id}
            onClick={() => setView(v.id)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm transition",
              view === v.id
                ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/30"
                : "bg-white/5 text-zinc-400 hover:text-zinc-200",
            )}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="space-y-8">
        {grouped.map((group) => (
          <section key={group.key}>
            <h2 className="mb-3 font-display text-sm font-semibold uppercase tracking-wider text-zinc-500">
              {group.key}
              <span className="ml-2 text-zinc-600">{group.items.length}</span>
            </h2>
            <div className="space-y-2">
              {group.items.map((r) => (
                <Link
                  key={r.id}
                  href={`/inbox/${r.id}`}
                  className="panel block p-4 transition hover:border-sky-400/30 hover:bg-white/[0.03]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className={bandColor(r.relevanceBand)}>
                          {r.relevanceBand ?? "NEW"}
                          {r.relevanceScore != null
                            ? ` · ${(r.relevanceScore * 100).toFixed(0)}%`
                            : ""}
                        </Badge>
                        {r.project && (
                          <span
                            className="rounded-md px-2 py-0.5 text-xs"
                            style={{
                              background: `${r.project.color}22`,
                              color: r.project.color,
                            }}
                          >
                            {r.project.name}
                          </span>
                        )}
                        <span className="text-xs text-zinc-500">
                          {formatRelative(r.createdAt)}
                        </span>
                      </div>
                      <h3 className="mt-2 truncate text-base font-medium text-zinc-100">
                        {r.subject}
                      </h3>
                      <p className="mt-1 text-sm text-zinc-400">
                        {r.submitterName}
                        {r.submitterCompany ? ` · ${r.submitterCompany}` : ""}
                        {r.assignedUser?.name
                          ? ` → ${r.assignedUser.name}`
                          : ""}
                      </p>
                      {r.relevanceReason && (
                        <p className="mt-2 line-clamp-2 text-xs text-zinc-500">
                          {r.relevanceReason}
                        </p>
                      )}
                    </div>
                  </div>
                </Link>
              ))}
              {!group.items.length && (
                <p className="text-sm text-zinc-500">Nothing here.</p>
              )}
            </div>
          </section>
        ))}
        {!grouped.length && (
          <p className="text-sm text-zinc-500">
            No requests yet. Share your intake portal to get started.
          </p>
        )}
      </div>
    </div>
  );
}
