"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RefreshCw } from "lucide-react";
import { formatRelative } from "@/lib/utils";

type MemberContext = {
  id: string;
  currentFocus: string | null;
  activeProjects: string[];
  keywords: string[];
  capacity: number;
  syncedAt: string;
  user: { name: string | null; email: string | null };
};

export function ContextPanel({
  members,
  myContext,
  providers,
}: {
  members: MemberContext[];
  myContext: MemberContext | null;
  providers: Array<{ id: string; displayName: string; description: string }>;
}) {
  const router = useRouter();
  const [focus, setFocus] = useState(myContext?.currentFocus ?? "");
  const [projects, setProjects] = useState(
    myContext?.activeProjects.join(", ") ?? "",
  );
  const [keywords, setKeywords] = useState(
    myContext?.keywords.join(", ") ?? "",
  );
  const [capacity, setCapacity] = useState(
    String(Math.round((myContext?.capacity ?? 0.7) * 100)),
  );
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    await fetch("/api/context/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currentFocus: focus,
        activeProjects: projects,
        keywords,
        capacity: Number(capacity) / 100,
      }),
    });
    setSaving(false);
    router.refresh();
  }

  async function sync() {
    setSyncing(true);
    setSyncMsg(null);
    const res = await fetch("/api/context/sync", { method: "POST" });
    const data = await res.json();
    setSyncing(false);
    if (data.results) {
      setSyncMsg(
        data.results
          .map(
            (r: { provider: string; count: number; error?: string }) =>
              `${r.provider}: ${r.count} snippets${r.error ? ` (${r.error})` : ""}`,
          )
          .join(" · "),
      );
    }
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">
            Live context
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            What the scorer and agent know about the team right now.
          </p>
        </div>
        <Button variant="secondary" onClick={sync} disabled={syncing}>
          <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          Sync integrations
        </Button>
      </div>

      {syncMsg && (
        <p className="text-xs text-zinc-500">{syncMsg}</p>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {providers.map((p) => (
          <div key={p.id} className="panel p-4">
            <div className="text-sm font-medium text-zinc-100">
              {p.displayName}
            </div>
            <p className="mt-1 text-xs text-zinc-500">{p.description}</p>
            <p className="mt-2 font-mono text-[10px] text-zinc-600">{p.id}</p>
          </div>
        ))}
      </div>

      <div className="panel p-5">
        <h2 className="font-display text-lg font-semibold">Your focus</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Manual context always wins over synced noise when set.
        </p>
        <div className="mt-4 space-y-3">
          <div>
            <label className="text-xs text-zinc-500">Current focus</label>
            <Textarea
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              className="mt-1"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs text-zinc-500">
                Active projects (comma-separated)
              </label>
              <Input
                value={projects}
                onChange={(e) => setProjects(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-500">
                Keywords (comma-separated)
              </label>
              <Input
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>
          <div className="max-w-xs">
            <label className="text-xs text-zinc-500">
              Capacity ({capacity}%)
            </label>
            <Input
              type="range"
              min={0}
              max={100}
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              className="mt-1 border-0 bg-transparent px-0"
            />
          </div>
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save context"}
          </Button>
        </div>
      </div>

      <div>
        <h2 className="mb-3 font-display text-lg font-semibold">Team</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {members.map((m) => (
            <div key={m.id} className="panel p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium text-zinc-100">
                    {m.user.name ?? m.user.email}
                  </div>
                  <div className="text-xs text-zinc-500">
                    Capacity {(m.capacity * 100).toFixed(0)}% · synced{" "}
                    {formatRelative(m.syncedAt)}
                  </div>
                </div>
              </div>
              <p className="mt-3 text-sm text-zinc-300">
                {m.currentFocus || "No focus set"}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {m.activeProjects.map((p) => (
                  <span
                    key={p}
                    className="rounded-md bg-emerald-400/10 px-2 py-0.5 text-[11px] text-emerald-300"
                  >
                    {p}
                  </span>
                ))}
                {m.keywords.slice(0, 6).map((k) => (
                  <span
                    key={k}
                    className="rounded-md bg-white/5 px-2 py-0.5 text-[11px] text-zinc-400"
                  >
                    {k}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
