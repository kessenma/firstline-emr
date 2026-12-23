// A stand-in for lib/specialties/assign.ts in route tests that run on a fake database (one
// that answers by table name and cannot run the catalogue's SQL). The rules are the real
// ones (decideSpecialties); only "what does the catalogue say" and "what do they hold" come
// from what the test gives. The real module on a real database: assign.db.test.ts.
//
//   mock.module("@/lib/specialties/assign", () =>
//     assignOnAFakeDatabase({ offered: DoctorSpecialties, heldBy: (id) => ... }));
import { eq } from "drizzle-orm";
import { patients, users } from "@/db/schema";
import * as rules from "../rules";

interface FakeHandle {
  update: (table: unknown) => { set: (values: Record<string, unknown>) => { where: (where: unknown) => unknown } };
}

export function assignOnAFakeDatabase(given: {
  /** The specialties the catalogue offers. */
  offered: readonly string[];
  /** What a person or patient holds now, as the reader would answer it. */
  heldBy: (id: string) => readonly string[];
}) {
  const key = (name: string) => name.trim().toLowerCase();
  const check = (kind: "person" | "patient", id: string | null, sent: unknown) => {
    const held = id === null ? [] : given.heldBy(id);
    return rules.decideSpecialties(kind, sent, held, async (names) => {
      const seen = new Set<string>();
      return names
        .map((name) => name.trim())
        .filter((name) => name !== "" && !seen.has(key(name)) && !!seen.add(key(name)))
        .map((sent) => {
          const heldName = held.find((name) => key(name) === key(sent));
          const offeredName = given.offered.find((name) => key(name) === key(sent));
          return { sent, name: heldName ?? offeredName ?? null, held: heldName !== undefined, offered: offeredName !== undefined };
        });
    });
  };
  const writePerson = async (handle: FakeHandle, userId: string, value: readonly string[], at = new Date()) => {
    await handle.update(users).set({ doctorSpecialty: [...value], updatedAt: at }).where(eq(users.id, userId));
  };
  const writePatient = async (handle: FakeHandle, patientId: string, value: readonly string[] | null, at = new Date()) => {
    await handle.update(patients).set({ specialties: value === null ? null : [...value], updatedAt: at }).where(eq(patients.id, patientId));
  };
  return {
    ...rules,
    checkPersonSpecialties: async (_handle: unknown, userId: string | null, sent: unknown) =>
      check("person", userId, typeof sent === "string" ? [sent] : sent),
    checkPatientSpecialties: async (_handle: unknown, patientId: string | null, sent: unknown) =>
      sent === null ? { ok: true as const, value: null } : check("patient", patientId, sent),
    writePersonSpecialties: writePerson,
    writePatientSpecialties: writePatient,
    assignPersonSpecialties: async (handle: FakeHandle, userId: string, sent: unknown, at?: Date) => {
      const result = await check("person", userId, typeof sent === "string" ? [sent] : sent);
      if (result.ok) await writePerson(handle, userId, result.value, at);
      return result;
    },
    assignPatientSpecialties: async (handle: FakeHandle, patientId: string, sent: unknown, at?: Date) => {
      const result = sent === null ? { ok: true as const, value: null } : await check("patient", patientId, sent);
      if (result.ok) await writePatient(handle, patientId, result.value, at);
      return result;
    },
  };
}
