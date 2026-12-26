import { describe, expect, it } from "vitest";
import { deriveInbox } from "./index.js";
import { makeSidebarThread, snapshot } from "./test-snapshot.js";

type Overrides = Parameters<typeof makeSidebarThread>[0];
const old = (overrides: Overrides = {}) =>
  makeSidebarThread({ id: "thr_old", latestAttentionAt: 50, lastReadAt: null, ...overrides });
const derive = (threads: ReturnType<typeof old>[], more = {}) =>
  deriveInbox(snapshot({ threads, inboxStartedAt: 1_000, ...more }));

describe("deriveInbox: marked unread by hand", () => {
  it("shows a thread older than the Inbox as new, and counts it", () => {
    const view = derive([old()]);
    expect(view.newForYou).toEqual([
      expect.objectContaining({ threadId: "thr_old", tier: "fyi", word: "unread" }),
    ]);
    expect(view.tabCount).toBe(1);
  });

  it("leaves out an old thread that is only unread, and one opened again", () => {
    expect(derive([old({ lastReadAt: 40 })]).newForYou).toEqual([]);
    expect(derive([old({ lastReadAt: 60 })]).newForYou).toEqual([]);
  });

  it("gives a marked child its own item, even while its parent runs", () => {
    const parent = makeSidebarThread({
      id: "thr_parent", status: "active", latestAttentionAt: 50, lastReadAt: 50,
    });
    const view = derive([parent, old({ id: "thr_child", parentThreadId: "thr_parent" })]);
    expect(view.newForYou).toEqual([
      expect.objectContaining({
        threadId: "thr_child", word: "unread", parentThreadId: "thr_parent",
        audienceReason: "Its own item: you marked it unread",
      }),
    ]);
  });

  it("keeps a running marked thread in the running count", () => {
    const view = derive([old({ status: "active" })]);
    expect(view.newForYou).toEqual([]);
    expect(view.running.map((entry) => entry.threadId)).toEqual(["thr_old"]);
  });
});
