// apps/web/lib/demo/intake.ts
//
// "Try the patient form" on a demo: a fresh, not-yet-registered patient for a
// visitor to fill in (docs/features/demo-telegram-plan.md, Phase 2B, flow A).
//
// It does what the product does when a new chat writes to the patient bot
// (app/api/telegram-thread/new-thread), with the product's own helpers: a
// patient, a chat row and a form token. The chat id is made up and nothing is
// sent anywhere. From there on the form page and its route are the product's
// own. The order of work and its rules are in lib/demo/intakeRules.ts; this
// file is the database side.
//
// The patient is an ordinary demo patient: every visitor sees it and the
// next reset removes it (plan D3).

import { randomBytes } from "node:crypto";
import { and, eq, isNull, like, ne, or } from "drizzle-orm";
import { Languages } from "@firstline/shared/constants";
import { db } from "@/db/connection";
import { patients } from "@/db/schema";
import {
  createPatient,
  createTelegramThread,
  deleteTelegramThread,
  generateIntakeToken,
} from "@/lib/telegram-db-helpers";
import { isDemo } from "./config";
import {
  DEMO_FORM_CHAT_PREFIX,
  startDemoIntakeWith,
  type DemoIntakeStarted,
  type DemoIntakeSteps,
  type UnfinishedFormPatient,
} from "./intakeRules";
import { DEMO_LIMITS, DEMO_LIMIT_MESSAGE, createWindowLimit, type WindowLimit } from "./limits";

/** The form link of a form-only patient works for a day; a reset removes it sooner. */
const FORM_LINK_DAYS = 1;

// One counter for the whole process, like the demo's other state
// (lib/demo/activity.ts): a bundler may load this module more than once.
const globalForIntake = globalThis as unknown as { __firstlineDemoFormStarts?: WindowLimit };

function formStarts(): WindowLimit {
  if (!globalForIntake.__firstlineDemoFormStarts) {
    globalForIntake.__firstlineDemoFormStarts = createWindowLimit(DEMO_LIMITS.formStart);
  }
  return globalForIntake.__firstlineDemoFormStarts;
}

/** A form-only patient whose form has not been sent. */
const unfinishedFormPatient = () =>
  and(
    like(patients.telegramChatId, `${DEMO_FORM_CHAT_PREFIX}%`),
    or(isNull(patients.hasSubmittedInfo), ne(patients.hasSubmittedInfo, true)),
  );

const steps: DemoIntakeSteps = {
  isDemo,
  allowStart: (address, nowMs) => formStarts().allow(address, nowMs),
  limitMessage: DEMO_LIMIT_MESSAGE,
  keepUnfinished: DEMO_LIMITS.unfinishedFormPatients,

  async unfinished() {
    const rows = await db
      .select({
        id: patients.id,
        telegramChatId: patients.telegramChatId,
        createdAt: patients.createdAt,
      })
      .from(patients)
      .where(unfinishedFormPatient());
    return rows.filter((row): row is UnfinishedFormPatient => row.telegramChatId !== null);
  },

  // Its chat row, then the patient. The form token goes with the patient
  // (foreign key, on delete cascade). Only ever a form-only patient nobody
  // filled in: the condition is repeated here.
  async remove(patient) {
    await deleteTelegramThread(patient.telegramChatId);
    await db.delete(patients).where(and(eq(patients.id, patient.id), unfinishedFormPatient()));
  },

  randomHex: () => randomBytes(8).toString("hex"),

  createPatient: (telegramChatId) =>
    createPatient({ telegramChatId, language: Languages.ENGLISH, hasSubmittedInfo: false }),

  async createChat(telegramChatId, patientId) {
    await createTelegramThread({
      chatId: telegramChatId,
      patientId,
      messages: [],
      status: "active",
      unreadCount: 0,
    });
  },

  createFormToken: (patientId, telegramChatId) =>
    generateIntakeToken(patientId, telegramChatId, FORM_LINK_DAYS),
};

/**
 * Make a fresh form-only patient and answer where its form is. Answers 404 on
 * a server that isn't a demo, before anything else is looked at.
 *
 * `address` is the caller's address (demoClientAddress in ./session).
 */
export function startDemoIntake(
  address: string,
  nowMs: number = Date.now(),
): Promise<DemoIntakeStarted> {
  return startDemoIntakeWith(steps, address, nowMs);
}
