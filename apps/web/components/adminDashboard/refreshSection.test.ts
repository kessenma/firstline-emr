// apps/web/components/adminDashboard/refreshSection.test.ts
//
// The dashboard's refresh reloads the open section's data instead of spinning for a second
// (docs/features/admin-parity, W4). Run against a real QueryClient, with no React.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { refreshOnScreen, waitUntilIdle } from "./refreshSection";

function counter(client: QueryClient, key: string, delayMs = 0) {
  let calls = 0;
  const observer = new QueryObserver(client, {
    queryKey: [key],
    queryFn: async () => {
      calls += 1;
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      return calls;
    },
  });
  return { observer, calls: () => calls };
}

async function mounted(client: QueryClient, key: string, delayMs = 0) {
  const c = counter(client, key, delayMs);
  const unsubscribe = c.observer.subscribe(() => {});
  await waitUntilIdle(client, 2000);
  return { ...c, unsubscribe };
}

describe("refreshOnScreen", () => {
  test("fetches the mounted section's queries again, and only those", async () => {
    const client = new QueryClient();
    const open = await mounted(client, "open-section");
    const closed = await mounted(client, "closed-section");
    closed.unsubscribe();
    expect([open.calls(), closed.calls()]).toEqual([1, 1]);

    await refreshOnScreen(client);
    expect(open.calls()).toBe(2);
    expect(closed.calls()).toBe(1);
    expect(client.getQueryData(["open-section"])).toBe(2);
    open.unsubscribe();
  });

  test("resolves only when the requests are done (the button spins until then)", async () => {
    const client = new QueryClient();
    const slow = await mounted(client, "slow", 150);
    const started = Date.now();
    await refreshOnScreen(client);
    expect(Date.now() - started).toBeGreaterThanOrEqual(140);
    expect(client.isFetching()).toBe(0);
    expect(slow.calls()).toBe(2);
    slow.unsubscribe();
  });

  test("a section that loads outside React Query is mounted again, and its queries fetch once", async () => {
    const client = new QueryClient();
    const before = await mounted(client, "mixed-section");
    let remounts = 0;
    let after: Awaited<ReturnType<typeof mounted>> | null = null;
    await refreshOnScreen(client, {
      remount: () => {
        remounts += 1;
        // What React does with the new key: the old view goes, the new one subscribes.
        before.unsubscribe();
        const next = counter(client, "mixed-section");
        const unsubscribe = next.observer.subscribe(() => {});
        after = { ...next, unsubscribe };
      },
    });
    expect(remounts).toBe(1);
    expect(before.calls()).toBe(1);
    expect(after!.calls()).toBe(1);
    expect(client.getQueryState(["mixed-section"])?.dataUpdateCount).toBe(2);
    after!.unsubscribe();
  });

  test("the wait gives up at its limit", async () => {
    const client = new QueryClient();
    const stuck = counter(client, "stuck", 5000);
    const unsubscribe = stuck.observer.subscribe(() => {});
    const started = Date.now();
    await waitUntilIdle(client, 200);
    expect(Date.now() - started).toBeLessThan(1000);
    unsubscribe();
    client.clear();
  });
});

describe("the dashboard uses it", () => {
  const view = readFileSync(join(import.meta.dir, "AdminDashboardView.tsx"), "utf8");

  test("no one-second timer stands in for a reload", () => {
    expect(view).not.toMatch(/setTimeout\(\(\) => setIsRefreshing/);
    expect(view).toContain("refreshOnScreen(queryClient");
  });

  test("the open section has its own refresh button", () => {
    expect(view).toContain('label="Reload this section"');
  });
});

// Sections marked `reload: "queries"` keep their state on refresh, which is only right when
// every load they do goes through React Query. A file that pairs useEffect with fetch() is the
// sign of a load outside it: such a section must be left to remount.
describe("sections marked reload: queries", () => {
  const registry = readFileSync(join(import.meta.dir, "sectionRegistry.ts"), "utf8");
  const imports = new Map(
    [...registry.matchAll(/^import (?:\{ )?(\w+)(?: \})? from "([^"]+)";$/gm)].map((m) => [m[1], m[2]]),
  );
  const marked = [
    ...registry.matchAll(/id: "([a-z0-9-]+)",\n\s+icon: \w+,\n\s+component: (\w+),\n\s+reload: "queries",/g),
  ].map((m) => ({ id: m[1], component: m[2] }));

  function folderOf(component: string): string {
    const from = imports.get(component);
    if (!from) throw new Error(`no import for ${component}`);
    const rel = from.replace(/^@\/components\/adminDashboard\//, "./");
    return dirname(join(import.meta.dir, rel));
  }

  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) return files(full);
      return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
    });
  }

  test("the registry was read", () => {
    expect(marked.length).toBeGreaterThanOrEqual(10);
    expect(marked.map((m) => m.id)).toContain("statistics");
  });

  test("none of them loads data in an effect", () => {
    const offenders: string[] = [];
    for (const { id, component } of marked) {
      for (const file of files(folderOf(component))) {
        const text = readFileSync(file, "utf8");
        if (/useEffect\(/.test(text) && /\bfetch\(/.test(text)) offenders.push(`${id}: ${file}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("a section that does load in an effect would be caught", () => {
    // Patient intake loads its settings in an effect; it is (and must stay) unmarked.
    expect(marked.map((m) => m.id)).not.toContain("telegram-bot-settings");
    const intake = files(folderOf("PatientIntakeView")).map((f) => readFileSync(f, "utf8"));
    expect(intake.some((t) => /useEffect\(/.test(t) && /\bfetch\(/.test(t))).toBe(true);
  });
});
