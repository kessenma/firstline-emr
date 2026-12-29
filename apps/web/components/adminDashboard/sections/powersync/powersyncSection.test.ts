// The PowerSync admin section shows only what the server really has:
// - no fake queue controls (D3 of docs/features/admin-api-fixes): the Pending Queue tab,
//   Retry all failed and Clear completed, and their three placeholder routes, are gone, and
//   nothing in the web app or the phone app still calls those routes;
// - "Load more" on the processed queue asks for the next page and keeps the rows it has;
// - no "Uptime" card: the liveness probe sends no start time (touched_at is the last activity).
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const web = join(import.meta.dir, "../../../..");
const repo = join(web, "../..");
const GONE = ["pending-queue", "retry-all-failed", "clear-completed-queue"];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

describe("fake queue controls", () => {
  test("the three placeholder routes are gone", () => {
    for (const name of GONE) expect(existsSync(join(web, "app/api/powersync", name))).toBe(false);
  });

  test("no web or phone source calls them", () => {
    const roots = ["apps/web/app", "apps/web/components", "apps/web/lib", "apps/mobile/src"];
    const hits: string[] = [];
    for (const root of roots) {
      for (const file of sourceFiles(join(repo, root))) {
        const text = readFileSync(file, "utf8");
        for (const name of GONE) if (text.includes(`powersync/${name}`)) hits.push(`${relative(repo, file)} ${name}`);
      }
    }
    expect(hits).toEqual([]);
  });

  test("the section has no Pending Queue tab and no queue viewer", () => {
    const view = readFileSync(join(import.meta.dir, "PowerSyncView.tsx"), "utf8");
    expect(view).not.toContain("Pending Queue");
    expect(view).not.toContain("QueueViewer from \"./QueueViewer\"");
    expect(existsSync(join(import.meta.dir, "QueueViewer.tsx"))).toBe(false);
  });
});

describe("processed queue paging", () => {
  test("the second page asks for offset 20 and the first for 0", async () => {
    const { processedQueueQuery } = await import("./processedQueuePaging");
    const asked: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      asked.push(String(url));
      return Response.json({ items: [], total: 45, hasMore: true });
    }) as typeof fetch;
    try {
      const q = processedQueueQuery("all", "all");
      await q.queryFn({ pageParam: 0 });
      await q.queryFn({ pageParam: 20 });
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(asked[0]).toContain("offset=0");
    expect(asked[1]).toContain("offset=20");
    expect(asked[1]).toContain("limit=20");
  });

  test("the next page follows the pages loaded, and stops when the server has no more", async () => {
    const { processedQueueQuery } = await import("./processedQueuePaging");
    const q = processedQueueQuery("all", "all");
    const page = (hasMore: boolean) => ({ items: [], total: 45, hasMore });
    expect(q.getNextPageParam(page(true), [page(true)])).toBe(20);
    expect(q.getNextPageParam(page(true), [page(true), page(true)])).toBe(40);
    expect(q.getNextPageParam(page(false), [page(true), page(true), page(false)])).toBeUndefined();
  });

  test("the query key holds the filters, not a page number (a new page must not reset the list)", async () => {
    const { processedQueueQuery } = await import("./processedQueuePaging");
    expect(processedQueueQuery("user_profile_logs", "update").queryKey).toEqual([
      "processedQueue",
      "user_profile_logs",
      "update",
    ]);
  });

  test("rows of all loaded pages are kept once each, in order", async () => {
    const { processedQueueItems } = await import("./processedQueuePaging");
    const p1 = { items: [{ id: "a" }, { id: "b" }], total: 3, hasMore: true };
    const p2 = { items: [{ id: "b" }, { id: "c" }], total: 3, hasMore: false };
    expect(processedQueueItems([p1, p2] as never).map((i: { id: string }) => i.id)).toEqual(["a", "b", "c"]);
  });
});

describe("overview cards", () => {
  test("show no Uptime card, since the probe sends no start time", async () => {
    const { default: OverviewTab } = await import("./OverviewTab");
    const html = renderToStaticMarkup(
      React.createElement(OverviewTab as React.ComponentType<Record<string, unknown>>, {
        healthData: { ready: true, started: true, touched_at: new Date().toISOString(), duration: 12 },
        isLoading: false,
        error: null,
        lastChecked: new Date(),
        getStatusBadgeColor: () => "",
      }),
    );
    expect(html).toContain("Service Status");
    expect(html).not.toContain("Uptime");
  });
});
