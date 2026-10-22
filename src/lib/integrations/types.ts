/**
 * Modular context-source contract.
 * Add Jira, Notion, Slack, etc. by implementing ContextSource and
 * registering in registry.ts — no changes to scoring or agent required.
 */

export type ContextSnippet = {
  source: string;
  userEmail?: string;
  userId?: string;
  title: string;
  summary: string;
  keywords: string[];
  projectHints: string[];
  capacityHint?: number;
  startsAt?: string;
  endsAt?: string;
  url?: string;
  raw?: unknown;
};

export type SyncResult = {
  provider: string;
  snippets: ContextSnippet[];
  syncedAt: Date;
  error?: string;
};

export interface ContextSource {
  /** Stable id matching IntegrationConfig.provider */
  id: string;
  displayName: string;
  description: string;
  /**
   * Pull latest context for a team.
   * Implementations should be resilient — return empty snippets + error on failure.
   */
  sync(teamId: string, config: Record<string, unknown>): Promise<SyncResult>;
}
