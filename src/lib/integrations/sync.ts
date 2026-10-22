import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { listContextSources, getContextSource } from "./registry";
import type { SyncResult } from "./types";

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/**
 * Run enabled integrations for a team and fold results into TeamMemberContext.
 */
export async function syncTeamContext(teamId: string): Promise<SyncResult[]> {
  const configs = await prisma.integrationConfig.findMany({
    where: { teamId, enabled: true },
  });

  const providers =
    configs.length > 0
      ? configs
      : listContextSources().map((s) => ({
          provider: s.id,
          config: {},
        }));

  const results: SyncResult[] = [];

  for (const cfg of providers) {
    const source = getContextSource(cfg.provider);
    if (!source) continue;

    const config =
      typeof cfg.config === "object" && cfg.config !== null
        ? (cfg.config as Record<string, unknown>)
        : {};

    const result = await source.sync(teamId, config);
    results.push(result);
  }

  await applySnippetsToMemberContext(teamId, results);
  return results;
}

async function applySnippetsToMemberContext(
  teamId: string,
  results: SyncResult[],
) {
  const members = await prisma.teamMember.findMany({
    where: { teamId },
    include: { user: true },
  });

  const byEmail = new Map(
    members
      .filter((m) => m.user.email)
      .map((m) => [m.user.email!.toLowerCase(), m]),
  );
  const byUserId = new Map(members.map((m) => [m.userId, m]));

  const buckets = new Map<
    string,
    {
      keywords: Set<string>;
      projects: Set<string>;
      calendarEvents: unknown[];
      issues: unknown[];
      sourceSnapshots: unknown[];
      capacityHints: number[];
      focusParts: string[];
    }
  >();

  function bucket(userId: string) {
    if (!buckets.has(userId)) {
      buckets.set(userId, {
        keywords: new Set(),
        projects: new Set(),
        calendarEvents: [],
        issues: [],
        sourceSnapshots: [],
        capacityHints: [],
        focusParts: [],
      });
    }
    return buckets.get(userId)!;
  }

  for (const result of results) {
    for (const snip of result.snippets) {
      let member =
        (snip.userId && byUserId.get(snip.userId)) ||
        (snip.userEmail && byEmail.get(snip.userEmail.toLowerCase()));

      // Broadcast team-wide hints to all members when unassigned
      const targets = member ? [member] : members;

      for (const t of targets) {
        const b = bucket(t.userId);
        snip.keywords.forEach((k) => b.keywords.add(k.toLowerCase()));
        snip.projectHints.forEach((p) => b.projects.add(p));
        b.focusParts.push(`[${snip.source}] ${snip.title}: ${snip.summary}`);
        b.sourceSnapshots.push({
          source: snip.source,
          title: snip.title,
          summary: snip.summary,
        });
        if (snip.source === "google-calendar") b.calendarEvents.push(snip);
        if (snip.source === "linear") b.issues.push(snip);
        if (typeof snip.capacityHint === "number") {
          b.capacityHints.push(snip.capacityHint);
        }
      }
    }
  }

  for (const [userId, b] of buckets) {
    const existing = await prisma.teamMemberContext.findUnique({
      where: { teamId_userId: { teamId, userId } },
    });

    const capacity =
      b.capacityHints.length > 0
        ? b.capacityHints.reduce((a, c) => a + c, 0) / b.capacityHints.length
        : (existing?.capacity ?? 0.7);

    const generatedFocus = b.focusParts.slice(0, 8).join("\n");

    await prisma.teamMemberContext.upsert({
      where: { teamId_userId: { teamId, userId } },
      create: {
        teamId,
        userId,
        currentFocus: existing?.currentFocus || generatedFocus || null,
        activeProjects: [
          ...new Set([
            ...(existing?.activeProjects ?? []),
            ...Array.from(b.projects),
          ]),
        ],
        keywords: [
          ...new Set([
            ...(existing?.keywords ?? []),
            ...Array.from(b.keywords),
          ]),
        ],
        capacity,
        calendarEvents: asJson(b.calendarEvents),
        issues: asJson(b.issues),
        sourceSnapshots: asJson(b.sourceSnapshots),
        syncedAt: new Date(),
      },
      update: {
        // Preserve manual currentFocus if set; otherwise refresh from sync
        currentFocus: existing?.currentFocus || generatedFocus || null,
        activeProjects: [
          ...new Set([
            ...(existing?.activeProjects ?? []),
            ...Array.from(b.projects),
          ]),
        ],
        keywords: [
          ...new Set([
            ...(existing?.keywords ?? []),
            ...Array.from(b.keywords),
          ]),
        ],
        capacity,
        calendarEvents: asJson(b.calendarEvents),
        issues: asJson(b.issues),
        sourceSnapshots: asJson(b.sourceSnapshots),
        syncedAt: new Date(),
      },
    });
  }
}
