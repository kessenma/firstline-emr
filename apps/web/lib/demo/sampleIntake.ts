// apps/web/lib/demo/sampleIntake.ts
//
// The demo's "Send sample Arabic intake" (POST /api/demo/sample-intake; Gxza Health demo,
// decided ORG24): five made-up patients who write in Gaza Arabic (sampleIntakeCases.ts) arrive in
// the signed-in visitor's own space the way a Telegram intake brings a patient in: created with
// the status the visitor's set starts with (New for telehealth, lib/patient/statusSet.ts), the
// intake form's fields filled, the medicines and allergies as list rows written by the patient,
// tagged with the active intake mission or program, and triage told. Then MedGemma is asked to
// read just these patients at once (lib/medgemma/runNow.ts, requestRunNowFor), so the
// suggestions and any "look first" mark show within a minute or two.
//
// Who: a demo visitor's own account only (the session's; nothing in the request names an account
// or a space). The reviewer and the seeded staff get the demo's 403; off a demo, 404. At most
// SAMPLE_INTAKE_MAX_SENDS sends per space.

import { randomUUID } from "node:crypto";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import {
  demoBlockedBody,
  SAMPLE_INTAKE_MAX_SENDS,
  SAMPLE_INTAKE_TEXT,
  type SampleIntakeAnswer,
} from "@firstline/shared/demo";
import { validateCreateListItems } from "@firstline/shared/clinical";
import { isDemo } from "./config";
import { SAMPLE_INTAKE_CASES, SAMPLE_INTAKE_COUNTRY, type SampleIntakeCase } from "./sampleIntakeCases";

/** The chat id prefix of a sample patient: not a Telegram chat, never sent to. */
export const SAMPLE_CHAT_PREFIX = "demo-sample-";

export interface SampleIntakeOutcome {
  status: number;
  body: SampleIntakeAnswer | Record<string, unknown>;
}

/** What the route needs; the database work is passed in so the rule is tested without one. */
export interface SampleIntakeDeps {
  /** The signed-in account's space and visitor row (null: no such account). */
  account: (userId: string) => Promise<{ demoSpace: string | null; visitorId: string | null } | null>;
  /** How many sample patients the space holds already. */
  countInSpace: (space: string) => Promise<number>;
  /** Creates one patient as the Telegram intake would, in the creator's space; its id. */
  create: (c: SampleIntakeCase, creator: { userId: string; demoSpace: string }, now: Date) => Promise<string>;
  /** Asks MedGemma to read these patients now. */
  runNow: (ids: readonly string[]) => Promise<{ ok: boolean }>;
  /**
   * Makes sure a telehealth visitor's space has its telehealth clinicians
   * (lib/demo/telehealthClinicians.ts) before the patients arrive, so a specialty picked for
   * one has someone to tell. Never in the way of the intake.
   */
  clinicians?: (space: string) => Promise<void>;
}

export async function sendSampleIntake(params: {
  userId: string | null;
  deps: SampleIntakeDeps;
  now?: Date;
}): Promise<SampleIntakeOutcome> {
  if (!(await isDemo())) return { status: 404, body: { error: "Not found" } };
  if (!params.userId) return { status: 401, body: { error: "Unauthorized" } };
  const me = await params.deps.account(params.userId);
  if (!me?.demoSpace || !me.visitorId) return { status: 403, body: { ...demoBlockedBody() } };
  const held = await params.deps.countInSpace(me.demoSpace);
  if (held >= SAMPLE_INTAKE_MAX_SENDS * SAMPLE_INTAKE_CASES.length) {
    return { status: 409, body: { error: SAMPLE_INTAKE_TEXT.full } };
  }
  const now = params.now ?? new Date();
  await params.deps.clinicians?.(me.demoSpace).catch(() => undefined);
  const ids: string[] = [];
  for (const c of SAMPLE_INTAKE_CASES) {
    ids.push(await params.deps.create(c, { userId: params.userId, demoSpace: me.demoSpace }, now));
  }
  const asked = await params.deps.runNow(ids).catch(() => ({ ok: false }));
  const answer: SampleIntakeAnswer = {
    ok: true,
    patientIds: ids,
    medgemmaAsked: asked.ok,
    message: SAMPLE_INTAKE_TEXT.sent(ids.length, asked.ok),
  };
  return { status: 200, body: answer };
}

/** A date of birth for an age on `now` (mid-year, so the age reads right all year round). */
export function dobForAge(age: number, now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear() - age, 0, 1));
}

/** The real database work. */
export async function defaultSampleIntakeDeps(): Promise<SampleIntakeDeps> {
  const { db } = await import("@/db");
  const { patients, patientListItems, users } = await import("@/db/schema");
  const { createPatient } = await import("@/lib/telegram-db-helpers");
  const { createListItems } = await import("@/lib/clinical/listItems");
  const { intakeListItems } = await import("@/app/api/telegram-intake-form/[token]/intakeListItems");
  const { getActiveIntakeMission } = await import("@/lib/missions/getActiveIntakeMission");
  const { requestRunNowFor } = await import("@/lib/medgemma/runNow");

  return {
    account: async (userId) => {
      const [row] = await db
        .select({ demoSpace: users.demoSpace, visitorId: users.demoVisitorId })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return row ?? null;
    },
    countInSpace: async (space) => {
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(patients)
        .where(and(eq(patients.demoSpace, space), like(patients.telegramChatId, `${SAMPLE_CHAT_PREFIX}%`)));
      return row?.n ?? 0;
    },
    create: async (c, creator, now) => {
      // 1. The bot's first step: a patient row for the chat (createPatient, status from the
      //    visitor's set). The creator puts it in the visitor's space (demo_spaces.sql trigger).
      const patient = await createPatient(
        {
          telegramChatId: `${SAMPLE_CHAT_PREFIX}${randomUUID()}`,
          language: "Arabic",
          hasSubmittedInfo: false,
          createdById: creator.userId,
        },
        { demoSpace: creator.demoSpace },
      );
      // 2. The intake form: the fields it takes, the mission tag, its list rows, one transaction.
      const mission = await getActiveIntakeMission();
      await db.transaction(async (tx) => {
        await tx
          .update(patients)
          .set({
            firstName: c.firstName,
            lastName: c.lastName,
            dob: dobForAge(c.age, now),
            city: c.city,
            country: SAMPLE_INTAKE_COUNTRY,
            chiefComplaint: c.chiefComplaint,
            language: "Arabic",
            isPatient: true,
            ...(mission
              ? { missionId: mission.id, ...(mission.defaultIntakeHospital ? { hospital: mission.defaultIntakeHospital } : {}) }
              : {}),
            hasSubmittedInfo: true,
            updatedAt: now,
          })
          .where(eq(patients.id, patient.id));
        const existing = await tx
          .select({ kind: patientListItems.kind, text: patientListItems.text, status: patientListItems.status, code: patientListItems.code, codeSystem: patientListItems.codeSystem })
          .from(patientListItems)
          .where(and(eq(patientListItems.patientId, patient.id), inArray(patientListItems.kind, ["allergy", "medication"])));
        const items = intakeListItems(
          { noKnownAllergies: c.noKnownAllergies, allergies: c.allergyItems, medications: c.medicationItems },
          existing,
        );
        if (items.length > 0) {
          const checked = validateCreateListItems({ items });
          if (!checked.ok) throw new Error(`sample intake list items: ${checked.errors.join("; ")}`);
          await createListItems(tx, patient.id, checked.value.items, { source: "patient", user: null });
        }
      });
      // 3. Triage is told, as for a Telegram registration (only the visitor's own accounts:
      //    lib/demo/notificationSpace.ts). Never in the way of the intake.
      try {
        const { createTriageNotification } = await import("@/utils/notifications/triageNotification");
        const { noticeLink } = await import("@firstline/shared/notifications");
        const name = `${c.firstName} ${c.lastName}`;
        await createTriageNotification({
          message: `New patient registration: ${name} via Telegram`,
          patientId: patient.id,
          patientName: name,
          eventType: "registration",
          redirectTo: noticeLink("patient.intake_form", { patientId: patient.id }),
        });
      } catch (error) {
        console.error("[demo] sample intake: no triage notification:", error instanceof Error ? error.message : String(error));
      }
      return patient.id as string;
    },
    runNow: (ids) => requestRunNowFor(ids),
    clinicians: async (space) => {
      const { setupOfSpace } = await import("./visitorSetup");
      if ((await setupOfSpace(space)) !== "telehealth") return;
      const { giveTelehealthClinicians } = await import("./telehealthClinicians");
      await giveTelehealthClinicians(db, space);
    },
  };
}
