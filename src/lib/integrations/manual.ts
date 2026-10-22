import type { ContextSource, SyncResult } from "./types";
import { prisma } from "@/lib/db";

/**
 * Manual context source — reads TeamMemberContext rows already entered
 * by users in Settings. Always available; no API keys required.
 */
export const manualSource: ContextSource = {
  id: "manual",
  displayName: "Manual context",
  description: "Team-entered focus, projects, and capacity",

  async sync(teamId: string): Promise<SyncResult> {
    const contexts = await prisma.teamMemberContext.findMany({
      where: { teamId },
      include: { user: true },
    });

    const snippets = contexts.flatMap((ctx) => {
      const parts: SyncResult["snippets"] = [];
      if (ctx.currentFocus) {
        parts.push({
          source: "manual",
          userEmail: ctx.user.email ?? undefined,
          userId: ctx.userId,
          title: `${ctx.user.name ?? "Member"} focus`,
          summary: ctx.currentFocus,
          keywords: ctx.keywords,
          projectHints: ctx.activeProjects,
          capacityHint: ctx.capacity,
        });
      }
      return parts;
    });

    return { provider: "manual", snippets, syncedAt: new Date() };
  },
};
