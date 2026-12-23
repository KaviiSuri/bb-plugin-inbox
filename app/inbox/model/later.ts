// Later: put away without verifying, until the thread has something new.
import type { Later } from "../../../shared/inbox-verification.js";
import type { InboxItem } from "./types.js";

/** Still in Later: put there after the thread's latest attention. */
export function isLater(item: InboxItem, later: Later | undefined): boolean {
  return later !== undefined && later.laterAt >= item.attentionAt;
}
