"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2 } from "lucide-react";

export function IntakeForm({
  slug,
  teamName,
  allowedDomains,
}: {
  slug: string;
  teamName: string;
  allowedDomains: string[];
}) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const payload = {
      submitterName: String(fd.get("submitterName") ?? ""),
      submitterEmail: String(fd.get("submitterEmail") ?? ""),
      submitterCompany: String(fd.get("submitterCompany") ?? ""),
      subject: String(fd.get("subject") ?? ""),
      body: String(fd.get("body") ?? ""),
    };

    const res = await fetch(`/api/intake/${slug}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "Something went wrong");
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className="panel mx-auto max-w-lg p-8 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
        <h2 className="mt-4 font-display text-2xl font-semibold text-white">
          Request received
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          {teamName} will review this through Context. You don’t need an email
          address for their team — they’ll follow up if it matches their current
          work.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="panel mx-auto max-w-lg space-y-4 p-6 sm:p-8">
      <div>
        <label className="text-xs font-medium text-zinc-400">Your name</label>
        <Input name="submitterName" required className="mt-1" placeholder="Jordan Smith" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="text-xs font-medium text-zinc-400">
            Email {allowedDomains.length ? "(verified domain)" : "(optional)"}
          </label>
          <Input
            name="submitterEmail"
            type="email"
            required={allowedDomains.length > 0}
            className="mt-1"
            placeholder="you@company.com"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-zinc-400">Company</label>
          <Input name="submitterCompany" className="mt-1" placeholder="Acme" />
        </div>
      </div>
      <div>
        <label className="text-xs font-medium text-zinc-400">Subject</label>
        <Input
          name="subject"
          required
          className="mt-1"
          placeholder="What do you need?"
        />
      </div>
      <div>
        <label className="text-xs font-medium text-zinc-400">Details</label>
        <Textarea
          name="body"
          required
          className="mt-1 min-h-[140px]"
          placeholder="Describe the request, timeline, and why it matters…"
        />
      </div>
      {allowedDomains.length > 0 && (
        <p className="text-xs text-zinc-500">
          Allowed domains: {allowedDomains.join(", ")}
        </p>
      )}
      {error && <p className="text-sm text-rose-400">{error}</p>}
      <Button type="submit" disabled={loading} className="w-full">
        {loading ? "Submitting…" : "Submit request"}
      </Button>
      <p className="text-center text-[11px] text-zinc-500">
        No shared team inbox. Context routes this by relevance to live work.
      </p>
    </form>
  );
}
