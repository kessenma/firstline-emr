// Every data-exchange route has decided what a command-line token may do there (P8-A, CD5): the
// table in routes.ts lists each route and method, the route's code must say the same (its
// cliScope, or the connection guard's action), and the web-only ones refuse a CLI token with 401
// before reading anything. A route added without a row fails here.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CONNECTION_CLI_SCOPES, type ConnectionAction } from "@/app/api/admin/data-exchange/connection/_lib/guard";
import { CLI_NOT_ON_THIS_ROUTE } from "./keys/code";
import { CLI_ROUTE_RULES } from "./routes";

const WEB = path.resolve(import.meta.dir, "../..");
const DX_DIR = path.join(WEB, "app/api/admin/data-exchange");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

interface FoundRoute {
  route: string;
  file: string;
  method: (typeof METHODS)[number];
  /** The source of this method's function, up to the next exported function. */
  body: string;
}

function findRoutes(): FoundRoute[] {
  const files = [...new Bun.Glob("**/route.ts").scanSync({ cwd: DX_DIR })].sort();
  const found: FoundRoute[] = [];
  for (const rel of files) {
    const file = path.join(DX_DIR, rel);
    const src = readFileSync(file, "utf8");
    const dir = path.dirname(rel) === "." ? "" : `/${path.dirname(rel).split(path.sep).join("/")}`;
    const re = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g;
    const hits = [...src.matchAll(re)];
    hits.forEach((m, i) => {
      const end = i + 1 < hits.length ? hits[i + 1].index : src.length;
      found.push({
        route: `${m[1]} /api/admin/data-exchange${dir}`,
        file,
        method: m[1] as FoundRoute["method"],
        body: src.slice(m.index, end),
      });
    });
  }
  return found;
}

/** What the code asks of a CLI token: its cliScope, the guard action's scope, or none. */
function scopeInCode(body: string): string | null {
  const cli = /cliScope:\s*"([\w-]+)"/.exec(body);
  if (cli) return cli[1];
  const guard = /guard\(\s*request\s*,\s*"(\w+)"/.exec(body);
  if (guard) return CONNECTION_CLI_SCOPES[guard[1] as ConnectionAction] ?? null;
  return null;
}

const found = findRoutes();

describe("command-line scopes on data-exchange routes", () => {
  test("the scan sees the routes (sanity)", () => {
    expect(found.length).toBeGreaterThan(30);
    expect(found.map((f) => f.route)).toContain("GET /api/admin/data-exchange/jobs");
  });

  test("every route and method has a row, and every row a route", () => {
    const rows = new Set(CLI_ROUTE_RULES.map((r) => r.route));
    const routes = new Set(found.map((f) => f.route));
    expect([...routes].filter((r) => !rows.has(r))).toEqual([]);
    expect([...rows].filter((r) => !routes.has(r))).toEqual([]);
    expect(CLI_ROUTE_RULES.length).toBe(rows.size);
  });

  test("each route's code asks the scope its row says (or none for web only)", () => {
    const wrong = found
      .map((f) => {
        const rule = CLI_ROUTE_RULES.find((r) => r.route === f.route);
        return { route: f.route, table: rule?.scope ?? null, code: scopeInCode(f.body) };
      })
      .filter((x) => x.table !== x.code);
    expect(wrong).toEqual([]);
  });

  test("every row says why", () => {
    expect(CLI_ROUTE_RULES.filter((r) => !r.note.trim())).toEqual([]);
  });

  // The connection routes import the session layer (server-only), so their guard is tested
  // directly below with the same table.
  const webOnly = found.filter(
    (f) => CLI_ROUTE_RULES.find((r) => r.route === f.route)?.scope === null && !f.file.includes(`${path.sep}connection${path.sep}`),
  );
  for (const f of webOnly) {
    test(`${f.route} refuses a CLI token with 401`, async () => {
      const mod = (await import(f.file)) as Record<string, (req: Request, props?: unknown) => Promise<Response>>;
      const params = Promise.resolve({ id: "00000000-0000-4000-8000-000000000000", resourceType: "Patient", ref: "1" });
      const res = await mod[f.method](
        new Request(`http://localhost${f.route.split(" ")[1]}`, {
          method: f.method,
          headers: { authorization: "Bearer flc_madeup", "content-type": "application/json" },
          body: f.method === "GET" ? undefined : "{}",
        }),
        { params },
      );
      expect(res.status).toBe(401);
      expect((await res.json()).error).toBe(CLI_NOT_ON_THIS_ROUTE);
    });
  }
});
