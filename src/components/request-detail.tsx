"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { bandColor, formatRelative } from "@/lib/utils";
import { Check, ThumbsDown, ThumbsUp, X } from "lucide-react";

type Detail = {
  id: string;
  subject: string;
  body: string;
  submitterName: string;
  submitterEmail: string | null;
  submitterCompany: string | null;
  relevanceBand: string | null;
  relevanceScore: number | null;
  urgencyScore: number | null;
  valueScore: number | null;
  capacityFitScore: number | null;
  relevanceReason: string | null;
  status: string;
  createdAt: string;
  project: { name: string; color: string } | null;
  assignedUser: { name: string | null; email: string | null } | null;
  thread: {
    summary: string | null;
    messages: Array<{
      id: string;
      role: string;
      authorName: string | null;
      body: string;
      createdAt: string;
    }>;
  } | null;
  drafts: Array<{
    id: string;
    body: string;
    status: string;
    channel: string;
    createdAt: string;
  }>;
};

export function RequestDetail({ request }: { request: Detail }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function sendFeedback(relevant: boolean) {
    setBusy(true);
    await fetch(`/api/requests/${request.id}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ relevant, note: note || undefined }),
    });
    setBusy(false);
    router.refresh();
  }

  async function approveDraft(id: string, reject = false) {
    setBusy(true);
    await fetch(`/api/drafts/${id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reject }),
    });
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Badge className={bandColor(request.relevanceBand)}>
          {request.relevanceBand ?? "NEW"}
          {request.relevanceScore != null
            ? ` · ${(request.relevanceScore * 100).toFixed(0)}%`
            : ""}
        </Badge>
        <Badge className="border-white/10 text-zinc-400">{request.status}</Badge>
        {request.project && (
          <span
            className="rounded-md px-2 py-0.5 text-xs"
            style={{
              background: `${request.project.color}22`,
              color: request.project.color,
            }}
          >
            {request.project.name}
          </span>
        )}
        <span className="text-xs text-zinc-500">
          {formatRelative(request.createdAt)}
        </span>
      </div>

      <h1 className="font-display text-3xl font-semibold tracking-tight text-white">
        {request.subject}
      </h1>
      <p className="mt-2 text-sm text-zinc-400">
        {request.submitterName}
        {request.submitterCompany ? ` · ${request.submitterCompany}` : ""}
        {request.submitterEmail ? ` · ${request.submitterEmail}` : ""}
        {request.assignedUser
          ? ` → ${request.assignedUser.name ?? request.assignedUser.email}`
          : ""}
      </p>

      {(request.thread?.summary || request.relevanceReason) && (
        <div className="panel mt-6 border-sky-400/20 bg-sky-500/5 p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
            AI summary
          </div>
          <p className="mt-2 text-sm leading-relaxed text-zinc-200">
            {request.thread?.summary || request.relevanceReason}
          </p>
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-zinc-500">
            {request.urgencyScore != null && (
              <span>Urgency {(request.urgencyScore * 100).toFixed(0)}%</span>
            )}
            {request.valueScore != null && (
              <span>Value {(request.valueScore * 100).toFixed(0)}%</span>
            )}
            {request.capacityFitScore != null && (
              <span>
                Capacity fit {(request.capacityFitScore * 100).toFixed(0)}%
              </span>
            )}
          </div>
        </div>
      )}

      <div className="panel mt-6 p-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Original request
        </div>
        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">
          {request.body}
        </p>
      </div>

      {request.thread?.messages && request.thread.messages.length > 1 && (
        <div className="mt-6 space-y-3">
          <h2 className="font-display text-lg font-semibold">Thread</h2>
          {request.thread.messages.map((m) => (
            <div key={m.id} className="panel p-4">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>
                  {m.role} · {m.authorName ?? "—"}
                </span>
                <span>{formatRelative(m.createdAt)}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-200">
                {m.body}
              </p>
            </div>
          ))}
        </div>
      )}

      {request.drafts.length > 0 && (
        <div className="mt-8 space-y-3">
          <h2 className="font-display text-lg font-semibold">
            Draft replies
          </h2>
          {request.drafts.map((d) => (
            <div key={d.id} className="panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                <span>
                  {d.status} · {d.channel}
                </span>
                <span>{formatRelative(d.createdAt)}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-200">
                {d.body}
              </p>
              {d.status === "PENDING_APPROVAL" && (
                <div className="mt-3 flex gap-2">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => approveDraft(d.id)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve & send
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => approveDraft(d.id, true)}
                  >
                    <X className="h-3.5 w-3.5" />
                    Reject
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="panel mt-8 p-5">
        <h2 className="font-display text-lg font-semibold">
          Relevance feedback
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          Teach the scorer what matters to your team.
        </p>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional note…"
          className="mt-3 min-h-[72px] w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm"
        />
        <div className="mt-3 flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => sendFeedback(true)}
          >
            <ThumbsUp className="h-3.5 w-3.5" />
            Relevant
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => sendFeedback(false)}
          >
            <ThumbsDown className="h-3.5 w-3.5" />
            Not relevant
          </Button>
        </div>
      </div>
    </div>
  );
}
