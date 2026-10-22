/**
 * Stubs for future context sources.
 * Copy a stub, implement `sync()`, and register in `registry.ts`.
 */
import type { ContextSource } from "./types";

export const jiraStub: ContextSource = {
  id: "jira",
  displayName: "Jira",
  description: "Active issues and epic ownership (not wired in MVP)",
  async sync() {
    return {
      provider: "jira",
      snippets: [],
      syncedAt: new Date(),
      error: "Not implemented — add Jira Cloud REST client here",
    };
  },
};

export const notionStub: ContextSource = {
  id: "notion",
  displayName: "Notion",
  description: "Project pages and meeting notes (not wired in MVP)",
  async sync() {
    return {
      provider: "notion",
      snippets: [],
      syncedAt: new Date(),
      error: "Not implemented — add Notion API client here",
    };
  },
};

export const slackStub: ContextSource = {
  id: "slack",
  displayName: "Slack",
  description: "Active channels and recent keywords (not wired in MVP)",
  async sync() {
    return {
      provider: "slack",
      snippets: [],
      syncedAt: new Date(),
      error: "Not implemented — add Slack Web API client here",
    };
  },
};
