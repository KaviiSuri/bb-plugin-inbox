import { describe, expect, it } from "vitest";
import { holdStill, layoutOf } from "./hold-still.js";
import type { InboxItem, InboxView } from "./model/index.js";

function item(threadId: string, word: InboxItem["word"] = "answer"): InboxItem {
  return {
    threadId,
    title: threadId,
    tier: word === "failed" ? "broken" : "blocked",
    word,
    reason: "",
    evidence: null,
    attentionAt: 0,
  };
}

function view(
  newForYou: InboxItem[],
  seen: InboxItem[] = [],
  later: InboxItem[] = [],
): InboxView {
  return { newForYou, seen, later, running: [], tabCount: newForYou.length };
}

const ids = (items: InboxItem[]) => items.map((i) => i.threadId);

describe("holdStill: the list holds still while the human touches it", () => {
  it("keeps every row where it was, with its content kept current", () => {
    const held = layoutOf(view([item("a"), item("b")], [item("c")]));
    const next = holdStill(
      held,
      view([item("b"), item("a", "approve")], [item("c")]),
    );
    expect(ids(next.newForYou)).toEqual(["a", "b"]);
    expect(next.newForYou[0]?.word).toBe("approve");
  });

  it("keeps a row in its band after it was seen", () => {
    const held = layoutOf(view([item("a"), item("b")]));
    const next = holdStill(held, view([item("b")], [item("a")]));
    expect(ids(next.newForYou)).toEqual(["a", "b"]);
    expect(next.seen).toEqual([]);
  });

  it("adds new rows at the end of their band and drops gone ones", () => {
    const held = layoutOf(view([item("a"), item("b")]));
    const next = holdStill(held, view([item("new"), item("b")]));
    expect(ids(next.newForYou)).toEqual(["b", "new"]);
  });

  it("moves a row into Later at once, after the rows already there", () => {
    const held = layoutOf(view([item("a"), item("b")], [], [item("c")]));
    const next = holdStill(held, view([item("b")], [], [item("a"), item("c")]));
    expect(ids(next.newForYou)).toEqual(["b"]);
    expect(ids(next.later)).toEqual(["c", "a"]);
  });

  it("brings a row out of Later at once when it has something new", () => {
    const held = layoutOf(view([item("a")], [], [item("b")]));
    const next = holdStill(held, view([item("b"), item("a")]));
    expect(ids(next.newForYou)).toEqual(["a", "b"]);
    expect(next.later).toEqual([]);
  });
});
