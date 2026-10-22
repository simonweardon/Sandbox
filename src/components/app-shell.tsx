"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Inbox,
  Layers3,
  LogOut,
  Radio,
  Settings2,
} from "lucide-react";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/agent", label: "Agent", icon: Bot },
  { href: "/context", label: "Context", icon: Radio },
  { href: "/settings", label: "Settings", icon: Settings2 },
];

export function AppShell({
  children,
  userName,
  teamName,
}: {
  children: React.ReactNode;
  userName?: string | null;
  teamName?: string;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex w-full flex-row items-center justify-between border-b border-white/5 bg-black/20 px-4 py-3 md:w-56 md:flex-col md:items-stretch md:justify-start md:border-b-0 md:border-r md:px-3 md:py-5">
        <Link href="/inbox" className="mb-0 flex items-center gap-2 md:mb-8 md:px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-400/15 ring-1 ring-sky-400/30">
            <Layers3 className="h-3.5 w-3.5 text-sky-300" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-sm font-semibold">Context</div>
            <div className="hidden text-[11px] text-zinc-500 md:block">
              {teamName ?? "Team"}
            </div>
          </div>
        </Link>

        <nav className="flex gap-1 md:flex-col md:gap-0.5">
          {nav.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition",
                  active
                    ? "bg-sky-500/15 text-sky-200"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100",
                )}
              >
                <item.icon className="h-4 w-4" />
                <span className="hidden sm:inline">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto hidden border-t border-white/5 pt-4 md:block">
          <div className="px-2 text-xs text-zinc-500">Signed in as</div>
          <div className="px-2 text-sm text-zinc-200">
            {userName ?? "Member"}
          </div>
          <form
            action="/api/auth/signout"
            method="POST"
            className="mt-2 px-1"
            onSubmit={async (e) => {
              e.preventDefault();
              await fetch("/api/auth/signout", { method: "POST" });
              window.location.href = "/";
            }}
          >
            <button
              type="submit"
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <div className="flex-1 overflow-auto">{children}</div>
    </div>
  );
}
