// Marked unread: the human put the thread back on their list by hand. bb clears
// `lastReadAt` for that and only for that (new attention leaves the old read
// time), so it shows even where the other rules say there's nothing to do: a
// thread older than the Inbox, a verified one, or a child. Opening clears it.
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { isRunning } from "./running.js";
import { item, type Outcome } from "./types.js";

export function isMarkedUnread(thread: PluginSidebarThread): boolean {
  return thread.isUnread && thread.lastReadAt === null && !isRunning(thread);
}

/** Runs last: only when no other rule made an item or counts it as running. */
export function markedUnread(
  thread: PluginSidebarThread,
  outcome: Outcome,
): Outcome {
  if (outcome.kind !== "none" || !isMarkedUnread(thread)) return outcome;
  return item({ tier: "fyi", word: "unread", reason: "You marked it unread" });
}
