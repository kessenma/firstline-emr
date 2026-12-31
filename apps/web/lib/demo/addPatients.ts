// apps/web/lib/demo/addPatients.ts
//
// The demo's "Add demo patients" (Kyle's DP1-DP5; docs/features/demo-mode-contract.md, section 9):
// GET and POST /api/demo/patients/add. A demo visitor's own account gets 5 made-up patients
// picked at random from the pool (lib/demo/pool, copied into demo_patient_pool by
// poolTable.ts): telehealth cases for a telehealth visitor, surgical ones for everyone else. Each
// is written in the language the visitor picks (Arabic, English) or, for "mix", in one of the
// pool's languages at random. No case comes twice for a visitor until the pool is used up
// (demo_pool_draws, one row per case a space took); then the answer says so.
//
// The patients arrive the way a Telegram intake brings one in: created with the status the
// visitor's set starts with (New for telehealth, lib/patient/statusSet.ts), the intake form's
// fields filled, medicines, allergies and chronic diseases as list rows written by the patient,
// tagged with the active intake mission, and triage told. Then MedGemma is asked to read just
// these patients at once (lib/medgemma/runNow.ts), surgical ones included (DP4).
//
// What lands where (pool.ts names each column): the intake form's fields always; the Gaza telehealth form's
// answers Firstline has no column for (HbA1c, blood pressure, severity, internet, consent) stay
// in the pool's `facts` and reach the patient only where the patient typed them into the
// complaint. Sex: the Telegram intake form doesn't ask it, so a telehealth patient arrives with
// no gender, as a real one would; a surgical patient is a mission screening, where staff record
// it, so theirs is written (with the referral's diagnosis, ICD-10, planned operation, walking
// aid and past operations).
//
// The pool's test labels never leave the server: nothing here selects the `labels` column.
//
// Who: a demo visitor's own account only (the session's; nothing in the request names an account
// or a space). The reviewer and the seeded staff get the demo's 403; off a demo, 404.

import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import {
  ADD_DEMO_PATIENTS_COUNT,
  ADD_DEMO_PATIENTS_TEXT,
  demoBlockedBody,
  DEMO_PATIENTS_DEFAULT_LANGUAGE,
  DEMO_PATIENTS_MIX,
  type AddDemoPatientsAnswer,
  type DemoPatientsState,
  type DemoPoolKind,
} from "@firstline/shared/demo";
import { validateCreateListItems, type ListItemInput } from "@firstline/shared/clinical";
import { isDemo } from "./config";
import { POOL_LANGUAGE_NAMES, type PoolText, type SurgicalPoolText } from "./pool/pool";

/** The chat id prefix of a demo patient: not a Telegram chat, never sent to. */
export const SAMPLE_CHAT_PREFIX = "demo-sample-";

/** One pool case as the add flow reads it: never its labels. */
export interface PoolCase {
  caseKey: string;
  kind: DemoPoolKind;
  text: Record<string, PoolText | SurgicalPoolText>;
  facts: Record<string, unknown>;
}

export interface AddPatientsOutcome {
  status: number;
  body: AddDemoPatientsAnswer | DemoPatientsState | Record<string, unknown>;
}

/** What the routes need; the database work is passed in so the rules are tested without one. */
export interface AddPatientsDeps {
  /** The signed-in account's space and visitor row (null: no such account). */
  account: (userId: string) => Promise<{ demoSpace: string | null; visitorId: string | null } | null>;
  /** The visitor's answer to "surgical or telehealth" decides the pool. */
  kindOfSpace: (space: string) => Promise<DemoPoolKind>;
  /** Make sure demo_patient_pool holds the files (poolTable.ts; writes only when they changed). */
  ensurePool: () => Promise<void>;
  /** The pool's cases of a kind, with the languages each is written in. */
  poolKeys: (kind: DemoPoolKind) => Promise<Array<{ caseKey: string; languages: string[] }>>;
  /** The cases this space drew, and the choice of its latest draw. */
  drawn: (space: string) => Promise<{ keys: Set<string>; lastChoice: string | null }>;
  /** Claim these cases for the space; answers the keys it got (a parallel tap may have taken some). */
  reserve: (space: string, picks: ReadonlyArray<{ caseKey: string; language: string }>, choice: string, now: Date) => Promise<string[]>;
  /** The claimed cases, without labels. */
  load: (caseKeys: readonly string[]) => Promise<PoolCase[]>;
  /** Creates one patient as the Telegram intake would, in the creator's space; its id. */
  create: (c: PoolCase, language: string, creator: { userId: string; demoSpace: string }, now: Date) => Promise<string>;
  /** Notes which patient a drawn case became. */
  link: (space: string, caseKey: string, patientId: string) => Promise<void>;
  /** Asks MedGemma to read these patients now. */
  runNow: (ids: readonly string[]) => Promise<{ ok: boolean }>;
  /**
   * Makes sure a telehealth visitor's space has its telehealth clinicians
   * (lib/demo/telehealthClinicians.ts) before the patients arrive, so a specialty picked for
   * one has someone to tell. Never in the way of the add.
   */
  clinicians?: (space: string) => Promise<void>;
}

/** What a POST body asks for, or why it can't be read. */
export type AddRequest = { ok: true; language: string | null; count: number } | { ok: false; error: string };

/** Reads `{ language?, count? }`. The language is checked against the pool later. */
export function readAddRequest(body: unknown): AddRequest {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  let language: string | null = null;
  if (b.language !== undefined && b.language !== null) {
    if (typeof b.language !== "string" || !/^([a-z]{2}|mix)$/.test(b.language)) {
      return { ok: false, error: 'language must be a language of the demo patients or "mix"' };
    }
    language = b.language;
  }
  let count = ADD_DEMO_PATIENTS_COUNT;
  if (b.count !== undefined && b.count !== null) {
    if (typeof b.count !== "number" || !Number.isInteger(b.count) || b.count < 1 || b.count > ADD_DEMO_PATIENTS_COUNT) {
      return { ok: false, error: `count must be a whole number from 1 to ${ADD_DEMO_PATIENTS_COUNT}` };
    }
    count = b.count;
  }
  return { ok: true, language, count };
}

/** `n` items of `list` at random, each once (partial Fisher-Yates). */
export function pickAtRandom<T>(list: readonly T[], n: number, random: () => number = Math.random): T[] {
  const a = [...list];
  const take = Math.min(n, a.length);
  for (let i = 0; i < take; i++) {
    const j = i + Math.floor(random() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, take);
}

/**
 * The language of each of `n` patients: the choice itself, or for "mix" the pool's languages in
 * turn (so 5 patients in two languages give 3 and 2), in a random order.
 */
export function languagesFor(choice: string, n: number, poolLanguages: readonly string[], random: () => number = Math.random): string[] {
  if (choice !== DEMO_PATIENTS_MIX) return Array.from({ length: n }, () => choice);
  const langs = [...poolLanguages].sort();
  if (langs.length === 0) return [];
  const start = Math.floor(random() * langs.length);
  return pickAtRandom(
    Array.from({ length: n }, (_, i) => langs[(start + i) % langs.length]),
    n,
    random,
  );
}

/** The languages every case of the pool is written in (a choice must be one of them, or mix). */
export function commonLanguages(cases: ReadonlyArray<{ languages: string[] }>): string[] {
  if (cases.length === 0) return [];
  return cases.reduce<string[]>((acc, c) => acc.filter((l) => c.languages.includes(l)), [...cases[0].languages]).sort();
}

async function visitor(userId: string | null, deps: AddPatientsDeps): Promise<AddPatientsOutcome | { space: string }> {
  if (!(await isDemo())) return { status: 404, body: { error: "Not found" } };
  if (!userId) return { status: 401, body: { error: "Unauthorized" } };
  const me = await deps.account(userId);
  if (!me?.demoSpace || !me.visitorId) return { status: 403, body: { ...demoBlockedBody() } };
  return { space: me.demoSpace };
}

/** GET: what a tap would do now. */
export async function demoPatientsState(params: { userId: string | null; deps: AddPatientsDeps }): Promise<AddPatientsOutcome> {
  const who = await visitor(params.userId, params.deps);
  if (!("space" in who)) return who;
  const kind = await params.deps.kindOfSpace(who.space);
  await params.deps.ensurePool();
  const [keys, drawn] = await Promise.all([params.deps.poolKeys(kind), params.deps.drawn(who.space)]);
  const state: DemoPatientsState = {
    kind,
    language: drawn.lastChoice ?? DEMO_PATIENTS_DEFAULT_LANGUAGE[kind],
    remaining: keys.filter((k) => !drawn.keys.has(k.caseKey)).length,
    total: keys.length,
  };
  return { status: 200, body: state };
}

/** POST: add the patients. */
export async function addDemoPatients(params: {
  userId: string | null;
  body: unknown;
  deps: AddPatientsDeps;
  now?: Date;
  random?: () => number;
}): Promise<AddPatientsOutcome> {
  const { deps } = params;
  const who = await visitor(params.userId, deps);
  if (!("space" in who)) return who;
  const asked = readAddRequest(params.body);
  if (!asked.ok) return { status: 400, body: { error: asked.error } };
  const space = who.space;
  const kind = await deps.kindOfSpace(space);
  await deps.ensurePool();
  const [keys, drawn] = await Promise.all([deps.poolKeys(kind), deps.drawn(space)]);
  const languages = commonLanguages(keys);
  const choice = asked.language ?? drawn.lastChoice ?? DEMO_PATIENTS_DEFAULT_LANGUAGE[kind];
  if (choice !== DEMO_PATIENTS_MIX && !languages.includes(choice)) {
    return { status: 400, body: { error: `The demo patients are written in ${languages.join(", ")}` } };
  }
  const left = keys.filter((k) => !drawn.keys.has(k.caseKey)).map((k) => k.caseKey);
  if (left.length === 0) {
    return { status: 409, body: { error: ADD_DEMO_PATIENTS_TEXT.usedUp(keys.length), kind, remaining: 0, total: keys.length } };
  }
  const random = params.random ?? Math.random;
  const now = params.now ?? new Date();
  const picked = pickAtRandom(left, asked.count, random);
  const langs = languagesFor(choice, picked.length, languages, random);
  const plan = picked.map((caseKey, i) => ({ caseKey, language: langs[i] }));
  const got = new Set(await deps.reserve(space, plan, choice, now));
  const mine = plan.filter((p) => got.has(p.caseKey));
  if (mine.length === 0) {
    // Another tap of the same visitor took them in the same moment.
    return { status: 409, body: { error: ADD_DEMO_PATIENTS_TEXT.problem } };
  }
  if (kind === "telehealth") await deps.clinicians?.(space).catch(() => undefined);
  const cases = new Map((await deps.load(mine.map((p) => p.caseKey))).map((c) => [c.caseKey, c]));
  const ids: string[] = [];
  for (const p of mine) {
    const c = cases.get(p.caseKey);
    if (!c) continue;
    const id = await deps.create(c, p.language, { userId: params.userId!, demoSpace: space }, now);
    await deps.link(space, p.caseKey, id);
    ids.push(id);
  }
  const medgemma = await deps.runNow(ids).catch(() => ({ ok: false }));
  const answer: AddDemoPatientsAnswer = {
    ok: true,
    patientIds: ids,
    medgemmaAsked: medgemma.ok,
    message: ADD_DEMO_PATIENTS_TEXT.added(ids.length, medgemma.ok, kind),
    kind,
    language: choice,
    remaining: left.length - mine.length,
    total: keys.length,
  };
  return { status: 200, body: answer };
}

/**
 * The answer of the old POST /api/demo/sample-intake, kept for phone builds released with the
 * "Send sample Arabic intake" strip: 5 Arabic patients from the pool, in the old shape
 * ({ ok, patientIds, medgemmaAsked, message }).
 */
export async function sendSampleIntake(params: { userId: string | null; deps: AddPatientsDeps; now?: Date }): Promise<AddPatientsOutcome> {
  const out = await addDemoPatients({ ...params, body: { language: "ar", count: ADD_DEMO_PATIENTS_COUNT } });
  if (out.status !== 200) return out;
  const a = out.body as AddDemoPatientsAnswer;
  return { status: 200, body: { ok: true, patientIds: a.patientIds, medgemmaAsked: a.medgemmaAsked, message: a.message } };
}

/**
 * A date of birth for an age on `now`: 1 January of the birth year, so a whole-year age reads
 * right all year round. The pool gives babies under one as age 0 (their weeks or months are in
 * the complaint); they get a date four weeks back.
 */
export function dobForAge(age: number, now: Date): Date {
  if (age < 1) return new Date(now.getTime() - 28 * 24 * 60 * 60 * 1000);
  return new Date(Date.UTC(now.getUTCFullYear() - age, 0, 1));
}

/** The patient row's columns and list rows for a pool case in one language. */
export interface PatientPlan {
  columns: Record<string, unknown>;
  lists: { noKnownAllergies: boolean; allergies: string[]; medications: string[]; problems: string[]; surgeries: string[] };
}

export function patientPlan(c: PoolCase, language: string, now: Date): PatientPlan {
  const t = c.text[language];
  if (!t) throw new Error(`${c.caseKey} has no ${language} text`);
  const f = c.facts;
  const phone = f.phone as { countryCode?: string; phoneNumber?: string } | undefined;
  const columns: Record<string, unknown> = {
    firstName: t.firstName,
    lastName: t.lastName,
    dob: dobForAge(Number(f.age), now),
    city: t.city,
    country: f.country,
    chiefComplaint: t.chiefComplaint,
    language: POOL_LANGUAGE_NAMES[language] ?? language,
    isPatient: f.isPatient === true,
    ...(typeof f.patientRelation === "string" ? { patientRelation: f.patientRelation } : {}),
    ...(phone?.countryCode && phone.phoneNumber ? { phone: { countryCode: phone.countryCode, phoneNumber: phone.phoneNumber } } : {}),
    ...(typeof f.weightKg === "number" ? { weightValue: f.weightKg, weightUnit: "kg" } : {}),
  };
  const st = c.kind === "surgical" ? (t as SurgicalPoolText) : null;
  if (st) {
    columns.gender = f.sex;
    if (st.diagnosis) columns.diagnosis = st.diagnosis;
    if (st.plannedOperation) columns.plannedOperation = st.plannedOperation;
    if (typeof f.icd10 === "string") columns.icd10 = f.icd10;
    if (typeof f.baselineAmbu === "string") columns.baselineAmbu = f.baselineAmbu;
  }
  return {
    columns,
    lists: {
      noKnownAllergies: f.noKnownAllergies === true,
      allergies: [...t.allergies],
      medications: [...t.medications],
      problems: [...t.chronicDiseases],
      surgeries: st ? [...st.pastSurgicalHistory] : [],
    },
  };
}

/** The list rows of a plan, as the intake form writes them, plus chronic diseases and past operations. */
export function planListItems(
  plan: PatientPlan,
  intakeListItems: (a: { noKnownAllergies: boolean; allergies: string[]; medications: string[] }, existing: []) => ListItemInput[],
): ListItemInput[] {
  const { lists } = plan;
  return [
    ...intakeListItems({ noKnownAllergies: lists.noKnownAllergies, allergies: lists.allergies, medications: lists.medications }, []),
    ...lists.problems.map((text): ListItemInput => ({ kind: "problem", text, status: "active" })),
    ...lists.surgeries.map((text): ListItemInput => ({ kind: "surgery", text })),
  ];
}

const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

/** The real database work. */
export async function defaultAddPatientsDeps(): Promise<AddPatientsDeps> {
  const { db } = await import("@/db");
  const { patients, users } = await import("@/db/schema");
  const { createPatient } = await import("@/lib/telegram-db-helpers");
  const { createListItems } = await import("@/lib/clinical/listItems");
  const { intakeListItems } = await import("@/app/api/telegram-intake-form/[token]/intakeListItems");
  const { getActiveIntakeMission } = await import("@/lib/missions/getActiveIntakeMission");
  const { requestRunNowFor } = await import("@/lib/medgemma/runNow");
  const { syncDemoPatientPool } = await import("./poolTable");

  return {
    account: async (userId) => {
      const [row] = await db
        .select({ demoSpace: users.demoSpace, visitorId: users.demoVisitorId })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return row ?? null;
    },
    kindOfSpace: async (space) => {
      const { setupOfSpace } = await import("./visitorSetup");
      return (await setupOfSpace(space)) === "telehealth" ? "telehealth" : "surgical";
    },
    ensurePool: async () => {
      await syncDemoPatientPool(db);
    },
    poolKeys: async (kind) =>
      rowsOf<{ caseKey: string; languages: string[] }>(
        await db.execute(sql`
          select case_key as "caseKey", array(select jsonb_object_keys(text) order by 1) as languages
            from demo_patient_pool where kind = ${kind} order by case_key`),
      ),
    drawn: async (space) => {
      const rows = rowsOf<{ caseKey: string; choice: string }>(
        await db.execute(sql`
          select case_key as "caseKey", choice from demo_pool_draws
           where space = ${space}::uuid order by drawn_at desc, case_key`),
      );
      return { keys: new Set(rows.map((r) => r.caseKey)), lastChoice: rows[0]?.choice ?? null };
    },
    reserve: async (space, picks, choice, now) => {
      if (picks.length === 0) return [];
      const payload = JSON.stringify(picks);
      return rowsOf<{ case_key: string }>(
        await db.execute(sql`
          insert into demo_pool_draws (space, case_key, choice, language, drawn_at)
          select ${space}::uuid, p."caseKey", ${choice}, p.language, ${now.toISOString()}::timestamptz
            from jsonb_to_recordset(${payload}::jsonb) as p("caseKey" varchar, language varchar)
          on conflict (space, case_key) do nothing
          returning case_key`),
      ).map((r) => r.case_key);
    },
    load: async (caseKeys) => {
      if (caseKeys.length === 0) return [];
      // Every column but `labels`: the test answers stay in the table.
      return rowsOf<PoolCase>(
        await db.execute(sql`
          select case_key as "caseKey", kind, text, facts from demo_patient_pool
           where case_key in (select jsonb_array_elements_text(${JSON.stringify(caseKeys)}::jsonb))`),
      );
    },
    create: async (c, language, creator, now) => {
      const plan = patientPlan(c, language, now);
      // 1. The bot's first step: a patient row for the chat (createPatient, status from the
      //    visitor's set). The creator puts it in the visitor's space (demo_spaces.sql trigger).
      const patient = await createPatient(
        {
          telegramChatId: `${SAMPLE_CHAT_PREFIX}${randomUUID()}`,
          language: plan.columns.language as string,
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
            ...(plan.columns as Partial<typeof patients.$inferInsert>),
            ...(mission
              ? { missionId: mission.id, ...(mission.defaultIntakeHospital ? { hospital: mission.defaultIntakeHospital } : {}) }
              : {}),
            hasSubmittedInfo: true,
            updatedAt: now,
          })
          .where(eq(patients.id, patient.id));
        const items = planListItems(plan, intakeListItems);
        if (items.length > 0) {
          const checked = validateCreateListItems({ items });
          if (!checked.ok) throw new Error(`demo patient list items: ${checked.errors.join("; ")}`);
          await createListItems(tx, patient.id, checked.value.items, { source: "patient", user: null });
        }
      });
      // 3. Triage is told, as for a Telegram registration (only the visitor's own accounts:
      //    lib/demo/notificationSpace.ts). Never in the way of the add.
      try {
        const { createTriageNotification } = await import("@/utils/notifications/triageNotification");
        const { noticeLink } = await import("@firstline/shared/notifications");
        const name = `${plan.columns.firstName} ${plan.columns.lastName}`;
        await createTriageNotification({
          message: `New patient registration: ${name} via Telegram`,
          patientId: patient.id,
          patientName: name,
          eventType: "registration",
          redirectTo: noticeLink("patient.intake_form", { patientId: patient.id }),
        });
      } catch (error) {
        console.error("[demo] add patients: no triage notification:", error instanceof Error ? error.message : String(error));
      }
      return patient.id as string;
    },
    link: async (space, caseKey, patientId) => {
      await db.execute(sql`
        update demo_pool_draws set patient_id = ${patientId}::uuid
         where space = ${space}::uuid and case_key = ${caseKey}`);
    },
    runNow: (ids) => requestRunNowFor(ids),
    clinicians: async (space) => {
      const { giveTelehealthClinicians } = await import("./telehealthClinicians");
      await giveTelehealthClinicians(db, space);
    },
  };
}
