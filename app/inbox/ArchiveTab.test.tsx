// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { makePluginProject } from "../model/fixtures.js";
import {
  resetPreferencesSyncForTest,
  setPreferencesMirrorStorageForTest,
} from "../preferences/preferences-sync.js";
import { defaultPreferences } from "../../shared/preferences.js";

const app = await loadPluginApp(() => import("../../app"));
const registration = app.threadLists[0]!;

const archived = (id: string, title: string | null, archivedAt: number | null) =>
  ({ id, title, titleFallback: "Fallback title", projectId: "proj_app", archivedAt }) as never;

function renderArchive(overrides: Record<string, unknown> = {}) {
  setPreferencesMirrorStorageForTest(null);
  const list = vi.fn(async () => [archived("thr_a", "Older", 10), archived("thr_b", null, 20)]);
  const search = vi.fn(async () => ({
    archived: { results: [{ thread: archived("thr_c", "Found in text", 5), matches: [] }] },
  }) as never);
  const unarchive = vi.fn(async () => undefined as never);
  const onNavigate = vi.fn();
  const slot = renderSlot(
    registration,
    { activeThreadId: null, activeProjectId: null, isCompactViewport: true, onNavigate, searchQuery: "" },
    {
      sidebarThreads: {
        projects: [makePluginProject({ id: "proj_app", name: "App" })], sections: [], threads: [],
      },
      rpc: {
        listPreferences: () => ({ preferences: { ...defaultPreferences(), activeTab: "archive" } }),
        setPreference: (input: unknown) => input,
        inboxStart: () => ({ startedAt: 0 }),
        verifications: () => ({}), laters: () => ({}), turnEnds: () => ({}),
        status: () => ({}), pullRequests: () => ({}),
      },
      sdk: { threads: { list, search, unarchive, ...overrides } },
    },
  );
  return { slot, list, search, unarchive, onNavigate };
}

afterEach(() => {
  cleanup();
  resetPreferencesSyncForTest();
  setPreferencesMirrorStorageForTest(undefined);
});

it("lists archived threads newest first and opens one", async () => {
  const { slot, onNavigate } = renderArchive();
  await screen.findByText("Older");
  expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
    expect.stringContaining("Fallback title"),
    expect.stringContaining("Older"),
  ]);
  fireEvent.click(screen.getByText("Older"));
  expect(slot.inspection.navigateCalls).toEqual([{ method: "toThread", threadId: "thr_a" }]);
  expect(onNavigate).toHaveBeenCalledOnce();
});

it("searches message text", async () => {
  const { search } = renderArchive();
  await screen.findByText("Older");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "billing" } });
  await screen.findByText("Found in text");
  expect(search).toHaveBeenCalledWith(expect.objectContaining({ query: "billing" }));
  expect(screen.queryByText("Older")).toBeNull();
});

it("restores a thread and reads the archive again", async () => {
  const { unarchive, list } = renderArchive();
  fireEvent.click(await screen.findByRole("button", { name: "Restore Older" }));
  await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(1));
  expect(unarchive).toHaveBeenCalledWith({ threadId: "thr_a" });
});

it("says so when a restore fails", async () => {
  renderArchive({ unarchive: async () => { throw new Error("no"); } });
  fireEvent.click(await screen.findByRole("button", { name: "Restore Older" }));
  await screen.findByText("Couldn't restore the thread. Try again.");
});
