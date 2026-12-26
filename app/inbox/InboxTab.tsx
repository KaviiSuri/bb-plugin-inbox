// The Inbox tab in "Paper dots" (ADR 0001): one-line rows (dot, title, one
// word) under New for you, then a faded Seen band, then a collapsed Later
// section. Tapping a row opens its
// reason line, its evidence (Verify items only; scoped to what's new when a
// verified thread is coming back, with what was already verified a tap away)
// and visible buttons: Verify on Verify items only, Answer or Open, and Later.
// A child's own item names its parent and why it has one; folded children's
// news is listed with Open helper for a child's permission. Running threads
// are one counted line in a sticky footer, never rows.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ThreadTitle,
  experimental_ThreadStatusGlyph as ThreadStatusGlyph,
  experimental_resolveThreadStatus as resolveThreadStatus,
  useBbNavigate,
  useSdk,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { AudienceLines, FoldedChildren } from "./ChildAudience.js";
import { describeEvidence } from "./evidence.js";
import { holdStill, layoutOf, type HeldLayout } from "./hold-still.js";
import type {
  ComingBack,
  InboxItem,
  RunningThread,
  Tier,
} from "./model/index.js";
import type { InboxViewState } from "./useInboxView.js";
import { useSignOffActions, type SignOffActions } from "./useSignOffs.js";

/** Phone (drawer) widths get 40px tap targets; desktop keeps bb's row height. */
const ROW_HEIGHT_CLASS = "min-h-[var(--bb-sidebar-row-height)] max-md:min-h-10";
const BUTTON_HEIGHT_CLASS = "h-7 max-md:h-10";

/** After a touch ends, rows hold still this long before they may move. */
const TOUCH_HOLD_MS = 4_000;

export function InboxTab({
  state,
  activeThreadId,
  onNavigate,
}: {
  state: InboxViewState;
  activeThreadId: string | null;
  onNavigate: () => void;
}) {
  const navigate = useBbNavigate();
  const sdk = useSdk();
  const openThread = (threadId: string) => {
    navigate.toThread(threadId);
    onNavigate();
  };
  const [laterExpanded, setLaterExpanded] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const { view, handlers } = useHeldView(state);
  const actions = useSignOffActions(state.refreshSignOffs);

  if (!state.ready) return null;
  const empty = view.newForYou.length === 0 && view.seen.length === 0;
  const row = (item: InboxItem, faded: boolean, inLater = false) => (
    <ItemRow
      key={item.threadId}
      item={item}
      faded={faded}
      inLater={inLater}
      active={item.threadId === activeThreadId}
      open={openId === item.threadId}
      onToggle={() =>
        setOpenId((current) => (current === item.threadId ? null : item.threadId))
      }
      onOpenThread={(id) => {
        if (id === item.threadId && item.tier === "fyi") {
          // Navigating to the already-active owner does not remount its chat.
          // Explicitly read it so opening new folded reports clears FYI too.
          void sdk.threads.markRead({ threadId: id }).catch(() => {
            // Navigation still opens the thread; a later Open can retry.
          });
        }
        openThread(id);
      }}
      actions={actions}
      onSignOff={() =>
        setOpenId((current) => (current === item.threadId ? null : current))
      }
      onSignOffFailed={() => setOpenId((current) => current ?? item.threadId)}
    />
  );

  return (
    <>
      <div
        data-testid="inbox-list"
        className="flex flex-1 flex-col px-2 pb-2"
        {...handlers}
      >
        {view.newForYou.length > 0 ? (
          <section aria-label="New for you">
            <BandLabel>New for you</BandLabel>
            {view.newForYou.map((item) => row(item, false))}
          </section>
        ) : null}
        {view.seen.length > 0 ? (
          <section
            aria-label="Seen"
            className="mt-2 rounded-md bg-state-hover/60 pb-1"
          >
            <BandLabel>Seen</BandLabel>
            {view.seen.map((item) => row(item, true))}
          </section>
        ) : null}
        {empty ? (
          <p className="px-2 py-6 text-center text-xs text-subtle-foreground">
            Nothing needs you.
          </p>
        ) : null}
        {view.later.length > 0 ? (
          <section aria-label="Later" className="mt-2">
            <button
              type="button"
              aria-expanded={laterExpanded}
              onClick={() => setLaterExpanded((expanded) => !expanded)}
              className={cn(
                "flex w-full items-center gap-1.5 rounded-md px-2 text-left text-[11px] text-subtle-foreground hover:text-muted-foreground max-md:text-xs",
                BUTTON_HEIGHT_CLASS,
              )}
            >
              <span>Later</span>
              <span className="tabular-nums">{view.later.length}</span>
              <Icon
                name="ChevronRight"
                className={cn(
                  "size-3 transition-transform",
                  laterExpanded && "rotate-90",
                )}
              />
            </button>
            {laterExpanded
              ? view.later.map((item) => row(item, true, true))
              : null}
          </section>
        ) : null}
      </div>
      <RunningFooter
        running={view.running}
        threadsById={state.threadsById}
        onOpenThread={openThread}
      />
    </>
  );
}

/** Rows keep their band and place while a pointer or finger is on the list. */
function useHeldView(state: InboxViewState) {
  const [held, setHeld] = useState<HeldLayout | null>(null);
  const live = useRef(state.view);
  live.current = state.view;
  const release = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (release.current) clearTimeout(release.current);
    },
    [],
  );
  const handlers = useMemo(() => {
    const hold = () => {
      if (release.current) clearTimeout(release.current);
      setHeld((current) => current ?? layoutOf(live.current));
    };
    return {
      onPointerEnter: hold,
      onPointerDown: hold,
      onPointerLeave: (event: { pointerType: string }) => {
        if (release.current) clearTimeout(release.current);
        release.current = setTimeout(
          () => setHeld(null),
          event.pointerType === "mouse" ? 0 : TOUCH_HOLD_MS,
        );
      },
    };
  }, []);
  const view = useMemo(
    () => (held ? holdStill(held, state.view) : state.view),
    [held, state.view],
  );
  return { view, handlers };
}

function BandLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-2 pt-1.5 pb-0.5 text-[11px] text-subtle-foreground max-md:text-xs">
      {children}
    </div>
  );
}

/** Only what needs the human is coloured: amber asks, red is broken. */
function wordTone(tier: Tier): string {
  switch (tier) {
    case "blocked":
      return "text-amber-600 dark:text-amber-400";
    case "broken":
      return "text-destructive";
    default:
      return "text-subtle-foreground";
  }
}

function dotTone(tier: Tier): string {
  switch (tier) {
    case "blocked":
      return "bg-amber-500 dark:bg-amber-400";
    case "broken":
      return "bg-destructive";
    default:
      return "bg-subtle-foreground/60";
  }
}

const PRIMARY_BUTTON_CLASS =
  "bg-primary text-primary-foreground hover:bg-primary/90";
const SECONDARY_BUTTON_CLASS =
  "border border-border-hairline bg-sidebar text-sidebar-foreground hover:bg-state-hover";

function ItemRow({
  item,
  faded,
  inLater,
  active,
  open,
  onToggle,
  onOpenThread,
  actions,
  onSignOff,
  onSignOffFailed,
}: {
  item: InboxItem;
  faded: boolean;
  /** Already in Later, so the row doesn't offer it again. */
  inLater: boolean;
  active: boolean;
  open: boolean;
  onToggle: () => void;
  onOpenThread: (threadId: string) => void;
  actions: SignOffActions;
  /** Close this row as the sign-off starts: its answer can come much later. */
  onSignOff: () => void;
  onSignOffFailed: () => void;
}) {
  const [failure, setFailure] = useState<string | null>(null);
  const signOff = (kind: "verify" | "later") => {
    setFailure(null);
    // A sign-off covers exactly what this row shows. The item is derived
    // from the same snapshot as its thread, and its attention starts at the
    // thread's (a child's dated by its turn end) and only grows with folded
    // news, so the thread's own attention never exceeds it. Using the live
    // thread's instead could cover work the row never showed.
    onSignOff();
    actions[kind](item.threadId, item.attentionAt).catch(() => {
      setFailure(
        kind === "verify"
          ? "Couldn't save the verification. Try again."
          : "Couldn't put it in Later. Try again.",
      );
      onSignOffFailed();
    });
  };
  return (
    <div
      data-inbox-item={item.threadId}
      className={cn(
        "rounded-md",
        open && "bg-sidebar-accent",
        faded && !open && "opacity-60",
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${item.title}: ${item.word}`}
        onClick={onToggle}
        className={cn(
          "flex w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm text-sidebar-foreground",
          ROW_HEIGHT_CLASS,
          !open && "hover:bg-sidebar-accent",
          active && !open && "bg-state-active",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "inline-block size-1.5 shrink-0 rounded-full",
            dotTone(item.tier),
          )}
        />
        <span className="bb-thread-title min-w-0 flex-1 truncate">
          <ThreadTitle threadId={item.threadId} />
        </span>
        <span className={cn("shrink-0 text-xs", wordTone(item.tier))}>
          {item.word}
        </span>
      </button>
      {open ? (
        <div className="flex flex-col gap-1 pr-2 pb-1.5 pl-[1.375rem]">
          <span className={cn("text-xs break-words", wordTone(item.tier))}>
            {item.reason}
          </span>
          {item.evidence
            ? describeEvidence(item.evidence).map((line) => (
                <span
                  key={line}
                  data-inbox-evidence=""
                  className="text-xs break-words text-muted-foreground tabular-nums"
                >
                  {line}
                </span>
              ))
            : null}
          {item.comingBack && item.comingBack.verifiedPaths.length > 0 ? (
            <AlreadyVerified comingBack={item.comingBack} />
          ) : null}
          <AudienceLines item={item} />
          <FoldedChildren item={item} onOpenThread={onOpenThread} />
          <span className="-ml-2.5 flex flex-wrap items-center gap-1.5 pt-0.5">
            {item.childPermission ? (
              <RowButton
                className={PRIMARY_BUTTON_CLASS}
                onClick={() => onOpenThread(item.childPermission!.childThreadId)}
              >
                Open helper
              </RowButton>
            ) : null}
            {item.tier === "verify" ? (
              <RowButton
                className={PRIMARY_BUTTON_CLASS}
                onClick={() => signOff("verify")}
              >
                Verify
              </RowButton>
            ) : null}
            <RowButton
              className={
                item.tier === "verify" || item.childPermission
                  ? SECONDARY_BUTTON_CLASS
                  : PRIMARY_BUTTON_CLASS
              }
              onClick={() => onOpenThread(item.threadId)}
            >
              {item.tier === "blocked" && !item.childPermission
                ? "Answer"
                : "Open"}
            </RowButton>
            {inLater ? null : (
              <RowButton
                className={SECONDARY_BUTTON_CLASS}
                onClick={() => signOff("later")}
              >
                Later
              </RowButton>
            )}
          </span>
          {failure ? (
            <span role="alert" className="text-xs text-destructive">
              {failure}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** What the Verification covered: out of the way, one tap to see. */
function AlreadyVerified({ comingBack }: { comingBack: ComingBack }) {
  const [expanded, setExpanded] = useState(false);
  const count = comingBack.verifiedPaths.length;
  return (
    <div className="-ml-2.5 flex flex-col">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
        className={cn(
          "inline-flex w-fit items-center gap-1 rounded-md px-2.5 text-left text-xs text-subtle-foreground hover:text-muted-foreground max-md:text-sm",
          BUTTON_HEIGHT_CLASS,
        )}
      >
        <span>
          Already verified · {count === 1 ? "1 file" : `${count} files`}
        </span>
        <Icon
          name="ChevronRight"
          className={cn("size-3 transition-transform", expanded && "rotate-90")}
        />
      </button>
      {expanded ? (
        <div className="flex flex-col gap-0.5 pb-1 pl-2.5">
          <ul aria-label="Already verified" className="flex flex-col gap-0.5">
            {comingBack.verifiedFiles.map(({ path, content }) => (
              <li key={path} className="min-w-0 text-xs break-all text-muted-foreground">
                {content === undefined ? path : (
                  <details>
                    <summary className="flex min-h-10 cursor-pointer items-center rounded-md py-1">
                      {path}
                    </summary>
                    <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-all rounded border border-border-hairline p-2 text-[11px]">
                      {content || "(empty file)"}
                    </pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
          <span className="text-xs text-subtle-foreground">
            Verified on {comingBack.client}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function RowButton({
  className,
  onClick,
  children,
}: {
  className: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center justify-center rounded-md px-2.5 text-xs font-medium max-md:px-4 max-md:text-sm",
        BUTTON_HEIGHT_CLASS,
        className,
      )}
    >
      {children}
    </button>
  );
}

function RunningFooter({
  running,
  threadsById,
  onOpenThread,
}: {
  running: readonly RunningThread[];
  threadsById: ReadonlyMap<string, PluginSidebarThread>;
  onOpenThread: (threadId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (running.length === 0) return null;
  return (
    <div className="sticky bottom-0 z-[70] border-t border-border-hairline bg-sidebar px-2 py-1">
      {expanded ? (
        <ul
          aria-label="Running threads"
          className="flex max-h-[40vh] flex-col overflow-y-auto"
        >
          {running.map((entry) => (
            <li key={entry.threadId}>
              <button
                type="button"
                onClick={() => onOpenThread(entry.threadId)}
                className={cn(
                  "flex w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground",
                  ROW_HEIGHT_CLASS,
                )}
              >
                <span className="bb-thread-title min-w-0 flex-1 truncate">
                  <ThreadTitle threadId={entry.threadId} />
                </span>
                <RunningGlyph thread={threadsById.get(entry.threadId)} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
        className={cn(
          "flex w-full items-center gap-1.5 rounded-md px-2 text-left text-xs text-subtle-foreground hover:text-muted-foreground max-md:text-sm",
          BUTTON_HEIGHT_CLASS,
        )}
      >
        <span className="tabular-nums">{running.length}</span>
        <span>running</span>
        <Icon
          name="ChevronRight"
          className={cn(
            "size-3 transition-transform",
            expanded && "-rotate-90",
          )}
        />
      </button>
    </div>
  );
}

/** bb's own status glyph, resolved the way its list resolves it. */
function RunningGlyph({ thread }: { thread: PluginSidebarThread | undefined }) {
  if (!thread) return null;
  const status = resolveThreadStatus({
    thread,
    hiddenThreads: [],
    hasUnsubmittedDraft: false,
    rowStatus: null,
  });
  if (status.indicator === "none" && status.rowStatus === null) return null;
  return (
    <span className="flex size-4 shrink-0 items-center justify-center">
      <ThreadStatusGlyph indicator={status.indicator} rowStatus={status.rowStatus} />
    </span>
  );
}
