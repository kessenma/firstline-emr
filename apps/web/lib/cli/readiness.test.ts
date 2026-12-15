import { describe, expect, test } from "bun:test";
import { getTableName } from "drizzle-orm";
import { serverReadiness } from "./readiness";

// A stand-in for the two reads serverReadiness makes: the connection row, then its settings row.
function fakeDb(rows: { fhir_connections: unknown[]; fhir_auto_send: unknown[] }) {
  const read = (table: unknown) => async () => rows[getTableName(table as never) as keyof typeof rows] ?? [];
  return {
    select: () => ({
      from: (table: unknown) => ({ limit: read(table), where: () => ({ limit: read(table) }) }),
    }),
  } as never;
}

describe("serverReadiness (keys/self → readiness)", () => {
  test("booleans from the settings, nothing else", async () => {
    const r = await serverReadiness(fakeDb({ fhir_connections: [], fhir_auto_send: [] }), {
      objectStorage: () => true,
      connectionKey: () => false,
    });
    expect(r).toEqual({ objectStorage: true, connectionKey: false, autoSend: null });
  });

  test("automatic sending: null without a connection, off without a settings row, on for all or missions", async () => {
    const env = { objectStorage: () => false, connectionKey: () => true };
    const c = [{ id: "c1" }];
    expect((await serverReadiness(fakeDb({ fhir_connections: [], fhir_auto_send: [{ mode: "all" }] }), env)).autoSend).toBeNull();
    expect((await serverReadiness(fakeDb({ fhir_connections: c, fhir_auto_send: [] }), env)).autoSend).toBe(false);
    expect((await serverReadiness(fakeDb({ fhir_connections: c, fhir_auto_send: [{ mode: "off" }] }), env)).autoSend).toBe(false);
    expect((await serverReadiness(fakeDb({ fhir_connections: c, fhir_auto_send: [{ mode: "all" }] }), env)).autoSend).toBe(true);
    expect((await serverReadiness(fakeDb({ fhir_connections: c, fhir_auto_send: [{ mode: "missions" }] }), env)).autoSend).toBe(true);
  });

  test("reads the real settings by default: storage needs all four values, the key a usable value", async () => {
    const saved = { ...process.env };
    try {
      for (const n of ["OBJECT_STORAGE_ENDPOINT", "OBJECT_STORAGE_KEY", "OBJECT_STORAGE_SECRET", "OBJECT_STORAGE_BUCKET"]) {
        process.env[n] = "x";
      }
      process.env.FHIR_CONNECTION_KEY = "short";
      const db = fakeDb({ fhir_connections: [], fhir_auto_send: [] });
      expect(await serverReadiness(db)).toEqual({ objectStorage: true, connectionKey: false, autoSend: null });
      delete process.env.OBJECT_STORAGE_BUCKET;
      process.env.FHIR_CONNECTION_KEY = "made-up-connection-key-".repeat(2);
      expect(await serverReadiness(db)).toEqual({ objectStorage: false, connectionKey: true, autoSend: null });
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
    }
  });
});
