import type { ContextSource, SyncResult } from "./types";

const LINEAR_API = "https://api.linear.app/graphql";

/**
 * Linear issues as project context.
 * Config: { apiKey?: string } — falls back to LINEAR_API_KEY env.
 */
export const linearSource: ContextSource = {
  id: "linear",
  displayName: "Linear",
  description: "Active issues and project ownership",

  async sync(_teamId: string, config: Record<string, unknown>): Promise<SyncResult> {
    const apiKey =
      (config.apiKey as string | undefined) || process.env.LINEAR_API_KEY;

    if (!apiKey) {
      // Demo snippets from config when no API key
      if (Array.isArray(config.demoIssues)) {
        const snippets = (config.demoIssues as Array<{
          title: string;
          summary?: string;
          keywords?: string[];
          projectHints?: string[];
          assigneeEmail?: string;
          url?: string;
        }>).map((issue) => ({
          source: "linear",
          userEmail: issue.assigneeEmail,
          title: issue.title,
          summary: issue.summary ?? issue.title,
          keywords: issue.keywords ?? [],
          projectHints: issue.projectHints ?? [],
          url: issue.url,
        }));
        return { provider: "linear", snippets, syncedAt: new Date() };
      }

      return {
        provider: "linear",
        snippets: [],
        syncedAt: new Date(),
        error: "LINEAR_API_KEY not configured",
      };
    }

    const query = `
      query {
        issues(filter: { state: { type: { nin: ["completed", "canceled"] } } }, first: 50) {
          nodes {
            id
            title
            description
            url
            assignee { email name }
            project { name }
            labels { nodes { name } }
          }
        }
      }
    `;

    try {
      const res = await fetch(LINEAR_API, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: apiKey,
        },
        body: JSON.stringify({ query }),
      });

      if (!res.ok) {
        return {
          provider: "linear",
          snippets: [],
          syncedAt: new Date(),
          error: `Linear HTTP ${res.status}`,
        };
      }

      const json = (await res.json()) as {
        data?: {
          issues?: {
            nodes?: Array<{
              title: string;
              description?: string | null;
              url?: string;
              assignee?: { email?: string; name?: string } | null;
              project?: { name?: string } | null;
              labels?: { nodes?: Array<{ name: string }> };
            }>;
          };
        };
        errors?: unknown;
      };

      const snippets = (json.data?.issues?.nodes ?? []).map((issue) => {
        const labelNames = issue.labels?.nodes?.map((l) => l.name) ?? [];
        const projectName = issue.project?.name;
        return {
          source: "linear",
          userEmail: issue.assignee?.email ?? undefined,
          title: issue.title,
          summary: (issue.description ?? "").slice(0, 280) || issue.title,
          keywords: [...labelNames, ...(projectName ? [projectName] : [])],
          projectHints: projectName ? [projectName] : [],
          url: issue.url,
          raw: issue,
        };
      });

      return { provider: "linear", snippets, syncedAt: new Date() };
    } catch (err) {
      return {
        provider: "linear",
        snippets: [],
        syncedAt: new Date(),
        error: err instanceof Error ? err.message : "Linear sync error",
      };
    }
  },
};
