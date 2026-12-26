// The Archive tab: archived threads in the sidebar, newest first, with search
// by title and message text. A row opens the thread; the button beside it
// takes the thread out of the archive. Deleting stays out of here on purpose.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  experimental_useSidebarThreads,
  useBbNavigate,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 200;
const MIN_QUERY = 2;
const SEARCH_DELAY_MS = 300;
const SEARCH_LIMIT = "50";

type Sdk = ReturnType<typeof useSdk>;

interface ArchivedRow {
  id: string;
  title: string;
  projectId: string;
  archivedAt: number;
}

type ListedThread = Awaited<ReturnType<Sdk["threads"]["list"]>>[number];

function toRows(threads: readonly ListedThread[]): ArchivedRow[] {
  const rows = new Map<string, ArchivedRow>();
  for (const { id, title, titleFallback, projectId, archivedAt } of threads) {
    if (archivedAt === null) continue;
    rows.set(id, { id, title: title || titleFallback || id, projectId, archivedAt });
  }
  return [...rows.values()].sort((a, b) => b.archivedAt - a.archivedAt);
}

async function readArchive(sdk: Sdk, signal: AbortSignal): Promise<ArchivedRow[]> {
  const threads: ListedThread[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await sdk.threads.list({ archived: true, limit: PAGE_SIZE, offset, signal });
    threads.push(...page);
    if (page.length < PAGE_SIZE) return toRows(threads);
  }
}

async function searchArchive(
  sdk: Sdk,
  query: string,
  signal: AbortSignal,
): Promise<ArchivedRow[]> {
  const found = await sdk.threads.search({ query, limitPerGroup: SEARCH_LIMIT, signal });
  return toRows(found.archived.results.map(({ thread }) => thread));
}

export function ArchiveTab({
  activeThreadId,
  onNavigate,
}: {
  activeThreadId: string | null;
  onNavigate: () => void;
}) {
  const sdk = useSdk();
  const navigate = useBbNavigate();
  const { threads, projects } = experimental_useSidebarThreads();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<ArchivedRow[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const query = text.trim().length >= MIN_QUERY ? text.trim() : "";
  // Archiving or restoring anywhere changes the live list, so read again then.
  const liveIds = useMemo(() => threads.map(({ id }) => id).sort().join(), [threads]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(
      () => {
        (query ? searchArchive(sdk, query, signal) : readArchive(sdk, signal)).then(
          (next) => {
            if (signal.aborted) return;
            setRows(next);
            setFailure(null);
          },
          () => {
            if (!signal.aborted) setFailure("Couldn't read the archive.");
          },
        );
      },
      query ? SEARCH_DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [sdk, query, liveIds, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);
  const restore = (threadId: string) =>
    sdk.threads.unarchive({ threadId }).then(reload, () =>
      setFailure("Couldn't restore the thread. Try again."),
    );
  const projectName = (id: string) =>
    projects.find((project) => project.id === id)?.name ?? "";

  return (
    <div className="flex flex-1 flex-col px-2 pb-2">
      <Input
        type="search"
        aria-label="Search the archive"
        placeholder="Search the archive"
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="my-1.5 h-7 text-xs max-md:h-10 max-md:text-sm"
      />
      {failure ? (
        <div role="alert" className="flex items-center gap-2 px-2 py-1 text-xs text-destructive">
          <span className="flex-1">{failure}</span>
          <button type="button" className="underline" onClick={reload}>
            Reload
          </button>
        </div>
      ) : null}
      {rows?.length === 0 ? (
        <p className="px-2 py-6 text-center text-xs text-subtle-foreground">
          {query ? "Nothing found." : "The archive is empty."}
        </p>
      ) : null}
      <ul aria-label="Archived threads">
        {rows?.map((row) => (
          <li
            key={row.id}
            className={cn(
              "flex min-h-[var(--bb-sidebar-row-height)] items-center rounded-md hover:bg-sidebar-accent max-md:min-h-10",
              row.id === activeThreadId && "bg-state-active",
            )}
          >
            <button
              type="button"
              title={[row.title, projectName(row.projectId)].filter(Boolean).join(" · ")}
              onClick={() => {
                navigate.toThread(row.id);
                onNavigate();
              }}
              className="flex min-w-0 flex-1 items-center gap-2 self-stretch px-2 text-left text-sm text-sidebar-foreground"
            >
              <span className="min-w-0 flex-1 truncate">{row.title}</span>
              <span className="shrink-0 text-xs text-subtle-foreground">
                {new Date(row.archivedAt).toLocaleDateString(undefined, {
                  day: "numeric",
                  month: "short",
                })}
              </span>
            </button>
            <button
              type="button"
              aria-label={`Restore ${row.title}`}
              title="Restore from the archive"
              onClick={() => void restore(row.id)}
              className="shrink-0 self-stretch px-2 text-xs text-muted-foreground hover:text-sidebar-foreground"
            >
              Restore
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
