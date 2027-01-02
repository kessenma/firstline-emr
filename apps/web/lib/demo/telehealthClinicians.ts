// apps/web/lib/demo/telehealthClinicians.ts
//
// Made-up telehealth clinicians for the demo (telehealth demo, org-modules D14;
// docs/features/demo-per-visitor.md, "Telehealth clinicians"). The seeded clinic's doctors are
// all orthopedic, so a visitor who answered "Telehealth" found nobody for a Medicine or mental
// health specialty: the specialty cell's "No Clinicians Available", and nobody told.
//
// They are a visitor's own, like the visitor's patients (demo-per-visitor, step B): a telehealth
// visitor's space gets one approved clinician per telehealth specialty when the visitor answers
// or switches to telehealth, and again (if missing) before the sample intake. Ids are worked out
// from the space and the clinician's key (demo_copy_id), so making them twice changes nothing.
//
//   seen by    that visitor only: lists leave out every account of another space
//              (lib/demo/visitorLists.ts); the shared sync buckets send accounts without a space
//              only, the demo buckets the visitor's own space.
//   told       about the visitor's own patients (lib/demo/notificationSpace.ts: same space).
//   charts     by the chart rule, within the space (a clinician of the space, by specialty).
//   reset      kept with the space while the visitor uses the demo (visitorAwareDeletes in
//              lib/demo/visitors.ts), gone with it after.
//
// Nothing of the seed changes: the seeded clinic, the reviewer and a surgical visitor see what
// they saw before. Nothing here runs on a server that isn't a demo (the setup and the sample
// intake exist only on a demo). Every person here is invented.

import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { inArray } from "drizzle-orm";
import { CLINICIAN, type StoredAccountType } from "@firstline/shared/user";
import { db } from "@/db/connection";
import { users, userSettings } from "@/db/schema";
import { DEMO_DOMAIN, seedId, type SeedTx } from "./seed";
import { demoCopyId } from "./spaces";
import { putBackPersonSpecialties } from "@/lib/specialties/copy";
import { TELEHEALTH_POOL } from "./pool/pool";

type Handle = SeedTx | typeof db;

/**
 * Countries they serve: the telehealth demo patients write from Gaza or Egypt (the pool,
 * ./pool/telehealth.json, added by "Add demo patients") and the seeded patients from Jordan. A
 * specialty's notification goes to the clinicians who serve the patient's country
 * (/api/user-settings/get-by-specialty).
 */
export const TELEHEALTH_CLINICIAN_COUNTRIES: readonly string[] = [
  ...new Set([...TELEHEALTH_POOL.patients.map((p) => p.country), "Jordan"]),
];

export interface TelehealthClinician {
  key: string;
  firstName: string;
  lastName: string;
  /** A built-in specialty name of the Medicine or mental health field (specialties.sql). */
  specialty: string;
  gender: "Male" | "Female";
  languages: string[];
}

/** One per telehealth specialty the demo shows. Invented names. */
export const TELEHEALTH_CLINICIANS: readonly TelehealthClinician[] = [
  { key: "rania", firstName: "Rania", lastName: "Awad", specialty: "Family medicine", gender: "Female", languages: ["Arabic", "English"] },
  { key: "khaled", firstName: "Khaled", lastName: "Mansi", specialty: "Internal medicine", gender: "Male", languages: ["Arabic", "English"] },
  { key: "samir", firstName: "Samir", lastName: "Odeh", specialty: "Cardiology", gender: "Male", languages: ["Arabic", "English"] },
  { key: "dalia", firstName: "Dalia", lastName: "Shaheen", specialty: "Endocrinology and diabetes", gender: "Female", languages: ["Arabic", "English"] },
  { key: "yara", firstName: "Yara", lastName: "Abed", specialty: "Pediatrics", gender: "Female", languages: ["Arabic", "English", "French"] },
  { key: "hiba", firstName: "Hiba", lastName: "Jaber", specialty: "Psychotherapy", gender: "Female", languages: ["Arabic", "English"] },
  { key: "tariq", firstName: "Tariq", lastName: "Barakat", specialty: "Psychiatry", gender: "Male", languages: ["Arabic", "English"] },
];

/** The id a clinician's key stands for. Never a row itself: each space's clinician has its own. */
const clinicianKeyId = (key: string): string => seedId("users", `telehealth-${key}`);

/** The id of a clinician in a space. */
export const telehealthClinicianId = (space: string, key: string): string => demoCopyId(space, clinicianKeyId(key));

/**
 * The e-mail of a clinician in a space: unique per space, never a real address, and not in the
 * visitor domain (clients leave accounts of that domain out of lists as other visitors' own).
 */
export const telehealthClinicianEmail = (key: string, id: string): string =>
  `telehealth.${key}.${id.replace(/-/g, "").slice(0, 12)}@${DEMO_DOMAIN}`;

// One password hash for every clinician this process makes, of a random password nobody keeps
// (a hash per account costs about a tenth of a second). Nobody signs in as one.
let hashOnce: Promise<string> | null = null;
const unusablePasswordHash = () => (hashOnce ??= bcrypt.hash(randomBytes(32).toString("base64url"), 10));

/**
 * Give `space` its telehealth clinicians (a telehealth visitor's clinic). Those already there are
 * left as they are, so it can run at any time. Answers how many were made.
 */
export async function giveTelehealthClinicians(handle: Handle, space: string, now: Date = new Date()): Promise<number> {
  if (!space) return 0;
  const approved = new Date(now.getTime() - 40 * 86_400_000);
  let made = 0;
  for (const c of TELEHEALTH_CLINICIANS) {
    const id = telehealthClinicianId(space, c.key);
    const inserted = await handle
      .insert(users)
      .values({
        id,
        email: telehealthClinicianEmail(c.key, id),
        firstName: c.firstName,
        lastName: c.lastName,
        accountType: CLINICIAN as StoredAccountType,
        password: await unusablePasswordHash(),
        // No kind of care provider stated, like a visitor's own account.
        languages: c.languages,
        countries: [...TELEHEALTH_CLINICIAN_COUNTRIES],
        gender: c.gender,
        authorized: true,
        approvalDate: approved,
        createdAt: new Date(approved.getTime() - 86_400_000),
        updatedAt: now,
        demoSpace: space,
      })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (inserted.length === 0) continue;
    made += 1;
    // The one built-in name each holds, as a row (written whole, like the account: see
    // WRITES_NOT_THROUGH_ASSIGN in lib/specialties/readers.allow.ts).
    await putBackPersonSpecialties(handle, id, [c.specialty]);
    await handle
      .insert(userSettings)
      .values({ id: demoCopyId(space, seedId("user_settings", `telehealth-${c.key}`)), userId: id })
      .onConflictDoNothing();
  }
  return made;
}

/** The ids of the telehealth clinicians `space` holds, sorted. */
export async function telehealthCliniciansIn(handle: Handle, space: string): Promise<string[]> {
  const ids = TELEHEALTH_CLINICIANS.map((c) => telehealthClinicianId(space, c.key));
  const rows = await handle.select({ id: users.id }).from(users).where(inArray(users.id, ids));
  return rows.map((r) => r.id).sort();
}
