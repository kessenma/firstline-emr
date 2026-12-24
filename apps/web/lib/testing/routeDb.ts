// apps/web/lib/testing/routeDb.ts
//
// Stand-ins for "@/db" and "@/db/connection" in route tests.
//
// bun's mock.module lasts for the whole run, and a module loaded under one
// file's mock keeps that file's `db` object (lib/patient/chartAccessDb.ts,
// loaded by one route test, would keep using it in the next file). So every
// route test shares ONE stand-in object (kept on globalThis): it forwards to
// whichever file's fake database is active, and to the real connection module
// once no fake is (after the owning file's afterAll calls handOver()), so later
// DB suites in the same run use the real pool.
//
// - sharedDbStandIn(fakeDb): plug a hand-written fake in (chartAccessRoutes.test.ts).
// - routeDb(answers): a recording fake. Every select is answered by
//   `answer(table, params)`: the table's name and the bound values of its filter
//   (so a test can tell "the row with this id" from "the patient's leads").
//   Inserts, updates and deletes are recorded in `writes`; what they return
//   comes from `answerWrite`. The record of chart access (chart_access_log),
//   which the shared chart checks write themselves, is kept apart in
//   `chartAccess` (its reads find no earlier entry), so `writes` and `reads`
//   hold the route's own work.
//
// Used only by tests (not part of the app).

import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import * as conn from "@/db/connection";

const dialect = new PgDialect();

/** The record of chart access (lib/patient/chartAccessRecord.ts). */
const CHART_ACCESS_LOG = "chart_access_log";

export function tableName(table: unknown): string {
  const sym = Object.getOwnPropertySymbols(table ?? {}).find((s) => String(s).includes("Name"));
  return sym ? String((table as Record<symbol, unknown>)[sym]) : "?";
}

/** The bound values of a drizzle filter (empty for none). */
export function paramsOf(where: unknown): unknown[] {
  if (!where) return [];
  try {
    return dialect.sqlToQuery(where as SQL).params;
  } catch {
    return [];
  }
}

type AnyObject = Record<string | symbol, unknown>;

interface Shared {
  active: { db: AnyObject; pool: AnyObject } | null;
  real: { db: unknown; pool: unknown; getPool: () => unknown; testConnection: () => Promise<unknown> };
  connStandIn: {
    db: unknown;
    pool: unknown;
    getPool: () => unknown;
    testConnection: () => Promise<unknown>;
  };
}

const KEY = Symbol.for("firstline.test.routeDb");

function shared(): Shared {
  const g = globalThis as unknown as Record<symbol, Shared | undefined>;
  if (g[KEY]) return g[KEY];
  const state: Shared = {
    active: null,
    // The module as loaded before any route test replaced it.
    real: { db: conn.db, pool: conn.pool, getPool: conn.getPool, testConnection: conn.testConnection },
    connStandIn: undefined as unknown as Shared["connStandIn"],
  };
  const forward = (pick: (a: NonNullable<Shared["active"]>) => AnyObject, real: () => unknown) =>
    new Proxy({} as AnyObject, {
      get(_t, prop) {
        const target = (state.active ? pick(state.active) : real()) as AnyObject;
        const v = target[prop];
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
  state.connStandIn = {
    db: forward((a) => a.db, () => state.real.db),
    pool: forward((a) => a.pool, () => state.real.pool),
    getPool: () => (state.active ? state.active.pool : state.real.getPool()),
    testConnection: async () => (state.active ? true : state.real.testConnection()),
  };
  g[KEY] = state;
  return state;
}

/**
 * Makes `fakeDb` the database every route sees until handOver(). Mock "@/db"
 * with `{ ...schema, ...connStandIn }` and "@/db/connection" with `connStandIn`.
 */
export function sharedDbStandIn(fakeDb: object) {
  const s = shared();
  const mine = {
    db: fakeDb as AnyObject,
    pool: { query: async () => ({ rows: [] }), end: async () => {} } as AnyObject,
  };
  s.active = mine;
  return {
    connStandIn: s.connStandIn,
    handOver() {
      if (s.active === mine) s.active = null;
    },
  };
}

export interface RecordedWrite {
  op: "insert" | "update" | "delete";
  table: string;
  values?: unknown;
  params: unknown[];
}

export interface RouteDbAnswers {
  answer: (table: string, params: unknown[]) => unknown[];
  answerWrite?: (write: RecordedWrite) => unknown[];
}

export function routeDb(answers: RouteDbAnswers) {
  const writes: RecordedWrite[] = [];
  const reads: { table: string; params: unknown[] }[] = [];
  const chartAccess: RecordedWrite[] = [];

  function selectBuilder() {
    let table: unknown;
    let where: unknown;
    const b: AnyObject = {};
    b.from = (t: unknown) => ((table = t), b);
    b.where = (w: unknown) => ((where = w), b);
    for (const m of ["limit", "orderBy", "leftJoin", "innerJoin", "groupBy", "offset", "for"]) {
      b[m] = () => b;
    }
    b.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      try {
        const name = tableName(table);
        const params = paramsOf(where);
        if (name === CHART_ACCESS_LOG) return Promise.resolve([]).then(resolve, reject);
        reads.push({ table: name, params });
        return Promise.resolve(answers.answer(name, params)).then(resolve, reject);
      } catch (e) {
        return Promise.reject(e).then(resolve, reject);
      }
    };
    return b;
  }

  function writeBuilder(op: RecordedWrite["op"], table: unknown) {
    const write: RecordedWrite = { op, table: tableName(table), params: [] };
    (write.table === CHART_ACCESS_LOG ? chartAccess : writes).push(write);
    const b: AnyObject = {};
    b.values = (v: unknown) => ((write.values = v), b);
    b.set = (v: unknown) => ((write.values = v), b);
    b.where = (w: unknown) => ((write.params = paramsOf(w)), b);
    for (const m of ["returning", "onConflictDoUpdate", "onConflictDoNothing"]) b[m] = () => b;
    b.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve(
        write.table === CHART_ACCESS_LOG ? [{ id: "entry" }] : (answers.answerWrite?.(write) ?? []),
      ).then(resolve);
    return b;
  }

  const queryProxy = new Proxy(
    {},
    {
      get: (_t, name) => ({
        findFirst: async () => answers.answer(`query:${String(name)}`, [])[0],
        findMany: async () => answers.answer(`query:${String(name)}`, []),
      }),
    },
  );

  const fakeDb: AnyObject = {
    select: () => selectBuilder(),
    selectDistinct: () => selectBuilder(),
    insert: (t: unknown) => writeBuilder("insert", t),
    update: (t: unknown) => writeBuilder("update", t),
    delete: (t: unknown) => writeBuilder("delete", t),
    execute: async () => ({ rows: [] }),
    transaction: async (fn: (tx: unknown) => unknown) => fn(fakeDb),
    query: queryProxy,
  };

  const standIn = sharedDbStandIn(fakeDb);
  return {
    writes,
    reads,
    chartAccess,
    connStandIn: standIn.connStandIn,
    reset() {
      writes.length = 0;
      reads.length = 0;
      chartAccess.length = 0;
    },
    handOver: standIn.handOver,
  };
}
