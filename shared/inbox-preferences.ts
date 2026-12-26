// The Inbox's own synced preferences. Spread into upstream's
// `preferenceDefinitions` (shared/preferences.ts), so they share its server
// KV, realtime channel, localStorage mirror and `bb agent-inbox prefs` CLI.
import { z } from "zod";

export const sidebarTabSchema = z.enum(["threads", "inbox", "archive"]);
export type SidebarTab = z.infer<typeof sidebarTabSchema>;

export const inboxPreferenceDefinitions = {
  activeTab: {
    schema: sidebarTabSchema,
    defaultValue: "threads" as SidebarTab,
    description:
      "The sidebar tab shown: threads (the thread list), inbox (the Inbox) or archive (archived threads).",
    legacyKey: null,
  },
} as const;
