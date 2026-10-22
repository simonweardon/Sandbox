import type { ContextSource, SyncResult } from "./types";
import { prisma } from "@/lib/db";

/**
 * Google Calendar context source.
 * Uses stored OAuth access tokens from Account when available,
 * or a team-level service token in IntegrationConfig.config.accessToken.
 */
export const googleCalendarSource: ContextSource = {
  id: "google-calendar",
  displayName: "Google Calendar",
  description: "Meetings and focus blocks for the next 7 days",

  async sync(teamId: string, config: Record<string, unknown>): Promise<SyncResult> {
    const members = await prisma.teamMember.findMany({
      where: { teamId },
      include: {
        user: {
          include: {
            accounts: { where: { provider: "google" } },
          },
        },
      },
    });

    const snippets: SyncResult["snippets"] = [];
    const now = new Date();
    const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    for (const member of members) {
      const token =
        member.user.accounts[0]?.access_token ??
        (config.accessToken as string | undefined);

      if (!token) continue;

      try {
        const params = new URLSearchParams({
          timeMin: now.toISOString(),
          timeMax: weekAhead.toISOString(),
          singleEvents: "true",
          orderBy: "startTime",
          maxResults: "25",
        });

        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );

        if (!res.ok) {
          snippets.push({
            source: "google-calendar",
            userId: member.userId,
            userEmail: member.user.email ?? undefined,
            title: "Calendar sync failed",
            summary: `HTTP ${res.status}`,
            keywords: [],
            projectHints: [],
          });
          continue;
        }

        const data = (await res.json()) as {
          items?: Array<{
            summary?: string;
            description?: string;
            start?: { dateTime?: string; date?: string };
            end?: { dateTime?: string; date?: string };
            htmlLink?: string;
          }>;
        };

        for (const event of data.items ?? []) {
          const title = event.summary ?? "Untitled event";
          const desc = event.description ?? "";
          const keywords = extractKeywords(`${title} ${desc}`);
          snippets.push({
            source: "google-calendar",
            userId: member.userId,
            userEmail: member.user.email ?? undefined,
            title,
            summary: desc.slice(0, 280) || title,
            keywords,
            projectHints: keywords,
            startsAt: event.start?.dateTime ?? event.start?.date,
            endsAt: event.end?.dateTime ?? event.end?.date,
            url: event.htmlLink,
            raw: event,
          });
        }
      } catch (err) {
        return {
          provider: "google-calendar",
          snippets,
          syncedAt: new Date(),
          error: err instanceof Error ? err.message : "Calendar sync error",
        };
      }
    }

    // Demo fallback when no tokens: synthesize from config.demoEvents
    if (snippets.length === 0 && Array.isArray(config.demoEvents)) {
      for (const ev of config.demoEvents as Array<{
        userEmail?: string;
        title: string;
        summary?: string;
        keywords?: string[];
      }>) {
        snippets.push({
          source: "google-calendar",
          userEmail: ev.userEmail,
          title: ev.title,
          summary: ev.summary ?? ev.title,
          keywords: ev.keywords ?? extractKeywords(ev.title),
          projectHints: ev.keywords ?? [],
        });
      }
    }

    return { provider: "google-calendar", snippets, syncedAt: new Date() };
  },
};

function extractKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 12);
}
