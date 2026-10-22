"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Send, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };

const suggestions = [
  "What’s waiting on me that matches my current work?",
  "Show me everything relevant to the Q4 fundraise project",
  "Summarize all external requests from this week by relevance",
  "Draft a reply to the request from Acme about the API integration",
];

export function AgentChat({
  initialMessages = [],
  conversationId: initialConversationId,
}: {
  initialMessages?: Msg[];
  conversationId?: string;
}) {
  const [messages, setMessages] = useState<Msg[]>(initialMessages);
  const [input, setInput] = useState("");
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", content: trimmed }]);
    setLoading(true);

    try {
      const res = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, conversationId }),
      });
      const data = await res.json();
      if (data.conversationId) setConversationId(data.conversationId);
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: data.reply ?? data.error ?? "Something went wrong.",
        },
      ]);
    } catch {
      setMessages((m) => [
        ...m,
        { role: "assistant", content: "Network error — try again." },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col md:h-screen">
      <div className="border-b border-white/5 px-4 py-4 sm:px-6">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-sky-300" />
          <h1 className="font-display text-xl font-semibold">Agent</h1>
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Search, summarize, draft, reassign — outbound always needs approval.
        </p>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-6 scrollbar-thin sm:px-6">
        {!messages.length && (
          <div className="mx-auto max-w-2xl">
            <p className="mb-4 text-sm text-zinc-500">Try asking:</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="panel rounded-xl p-3 text-left text-sm text-zinc-300 transition hover:border-sky-400/30 hover:text-white"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div
            key={i}
            className={cn(
              "mx-auto max-w-2xl rounded-2xl px-4 py-3 text-sm leading-relaxed",
              m.role === "user"
                ? "bg-sky-500/15 text-sky-50"
                : "panel prose-agent text-zinc-200",
            )}
          >
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              {m.role === "user" ? "You" : "Context"}
            </div>
            <div className="whitespace-pre-wrap">{m.content}</div>
          </div>
        ))}

        {loading && (
          <div className="mx-auto max-w-2xl text-sm text-zinc-500">
            Thinking…
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        className="border-t border-white/5 p-4 sm:px-6"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <div className="mx-auto flex max-w-2xl gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Context anything about your requests…"
            className="h-11 flex-1 rounded-xl border border-white/10 bg-white/5 px-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
          />
          <Button type="submit" disabled={loading || !input.trim()} className="h-11">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </form>
    </div>
  );
}
