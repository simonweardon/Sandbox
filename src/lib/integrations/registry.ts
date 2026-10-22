import type { ContextSource } from "./types";
import { manualSource } from "./manual";
import { googleCalendarSource } from "./google-calendar";
import { linearSource } from "./linear";

/**
 * Register new context sources here. The sync engine and scoring pipeline
 * discover providers through this registry — no other rewrites needed.
 */
const sources: ContextSource[] = [
  manualSource,
  googleCalendarSource,
  linearSource,
  // Future: jiraSource, notionSource, slackSource, githubSource
];

export function listContextSources(): ContextSource[] {
  return [...sources];
}

export function getContextSource(id: string): ContextSource | undefined {
  return sources.find((s) => s.id === id);
}

export function registerContextSource(source: ContextSource) {
  const idx = sources.findIndex((s) => s.id === source.id);
  if (idx >= 0) sources[idx] = source;
  else sources.push(source);
}
