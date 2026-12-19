// The older notes list (GET /api/patient/notes/{id}) titles each note with the
// note type's title ("SOAP" for subjective), as the chart cards do.
//
// No database: "@/db" is replaced by a stand-in that answers the route's two
// reads, and hands over to the real module once this file is done (bun's
// mock.module lasts for the whole run).

import { afterAll, describe, expect, mock, test } from "bun:test";
import * as conn from "@/db/connection";
import * as schemaModule from "@/db/schema";

const PATIENT = "11111111-1111-4111-8111-111111111111";

const noteRows = [
  { id: "n1", noteType: "subjective", email: "a@example.test", date: new Date(0), content: { subjective: "Made-up" } },
  { id: "n2", noteType: "procedure", email: null, date: new Date(0), content: { procedureName: "Made-up" } },
  { id: "n3", noteType: "blank", email: null, date: new Date(0), content: { noteField: "Made-up" } },
  { id: "n4", noteType: null, email: null, date: new Date(0), content: null },
];

let call = 0;
function selectBuilder() {
  const b: Record<string, unknown> = {};
  for (const m of ["from", "where", "limit", "orderBy"]) b[m] = () => b;
  b.then = (resolve: (v: unknown) => unknown) => {
    call += 1;
    // First read: the patient; second: the notes.
    return Promise.resolve(call === 1 ? [{ id: PATIENT }] : noteRows).then(resolve);
  };
  return b;
}

let useFake = true;
const fakeDb = { select: () => selectBuilder() };
const dbStandIn = new Proxy({} as Record<string | symbol, unknown>, {
  get(_t, prop) {
    const target = (useFake ? fakeDb : conn.db) as Record<string | symbol, unknown>;
    const v = target[prop];
    return typeof v === "function" ? (v as Function).bind(target) : v;
  },
});
const realConn = { pool: conn.pool, getPool: conn.getPool, testConnection: conn.testConnection };
mock.module("@/db", () => ({ ...schemaModule, ...realConn, db: dbStandIn }));
mock.module("@/lib/dal", () => ({
  verifySessionFromRequest: async () => ({ isAuth: true, userId: "u1", accountType: "Doctor" }),
  verifySession: async () => ({ isAuth: true, userId: "u1", accountType: "Doctor" }),
}));

afterAll(() => {
  useFake = false;
});

describe("older notes list", () => {
  test("titles are the note types' titles, not the raw type", async () => {
    const { GET } = await import("@/app/api/patient/notes/[id]/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest(`http://localhost/api/patient/notes/${PATIENT}`), {
      params: Promise.resolve({ id: PATIENT }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { title: string }[];
    expect(body.map((n) => n.title)).toEqual(["SOAP", "Procedure", "Brief Note", "Note"]);
  });
});
