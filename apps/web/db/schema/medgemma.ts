// db/schema/medgemma.ts
// MedGemma, an optional model the organization connects (docs/features/medgemma, D2, D8).
//
// medgemma_settings: one row (id = 1) with the admin's choices (where the model runs, the
// schedule, the switches) and what the admin section shows about the last batch. The address,
// key and model name stay in the web app's environment (MEDGEMMA_URL, MEDGEMMA_API_KEY,
// MEDGEMMA_MODEL). Server-only and not in backups: where a model runs belongs to one server.
//
// medgemma_suggestions: the record of suggestions (D8), without the prompt text. One row per
// answer for one patient's details (the fingerprint of the fields sent, never the text), with
// what a person then did with it. Patient data: deleted with the patient, in backups, in demo
// spaces. Server-only (no sync rule names it). Read and written through apps/web/lib/medgemma.
import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { demoSpace } from "./demoSpace";
import { patients } from "./patients";
import { users } from "./users";

/** One row (id = 1). */
export const medgemmaSettings = pgTable("medgemma_settings", {
  id: integer("id").primaryKey().default(1),

  // Where the model runs (R1): "own_machine" (a VM or PC of the organization) or
  // "this_server" (beside Firstline; the free-memory check runs before each batch, R5).
  runsOn: varchar("runs_on", { length: 20 }).default("own_machine").notNull(),
  // Batches every 1, 3, 6, 12 or 24 hours (R4, MG7).
  scheduleHours: integer("schedule_hours").default(1).notNull(),
  // The admin says the connection answers fast enough for one patient at once (R4).
  suggestNowFast: boolean("suggest_now_fast").default(false).notNull(),
  // One switch per request. The triage specialty suggestion is on once a model is connected.
  triageSpecialtyOn: boolean("triage_specialty_on").default(true).notNull(),
  // The "look first" flag (telehealth.md, request (d); Beta): on once a model is connected,
  // and an admin may switch it off (MGT2).
  lookFirstOn: boolean("look_first_on").default(true).notNull(),
  // Hides every MedGemma button and line (MG4).
  hideButtons: boolean("hide_buttons").default(false).notNull(),

  // The batch runner (lib/medgemma/runner.ts).
  nextRunAt: timestamp("next_run_at", { withTimezone: true }),
  runRequestedAt: timestamp("run_requested_at", { withTimezone: true }),
  runningSince: timestamp("running_since", { withTimezone: true }),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastRunFinishedAt: timestamp("last_run_finished_at", { withTimezone: true }),
  lastRunCount: integer("last_run_count"),
  lastRunMs: integer("last_run_ms"),
  lastError: varchar("last_error", { length: 300 }),
  lastErrorAt: timestamp("last_error_at", { withTimezone: true }),
  // A batch put off for lack of free memory (R5), and the day admins were last told.
  lastPostponedAt: timestamp("last_postponed_at", { withTimezone: true }),
  lastPostponedDetail: varchar("last_postponed_detail", { length: 200 }),
  waitedNoticeOn: varchar("waited_notice_on", { length: 10 }),
  // Builds and the model (MG10). The update's hold: until when, why, and the commit of the
  // process that took it; a process of another commit ends it (lib/medgemma/hold.ts).
  holdUntil: timestamp("hold_until", { withTimezone: true }),
  holdReason: varchar("hold_reason", { length: 80 }),
  holdCommit: varchar("hold_commit", { length: 40 }),
  // Why the last batch paused between two patients ("hold", "memory" or "pressure"); cleared
  // when a batch runs to its end. The line itself is last_postponed_detail.
  pausedReason: varchar("paused_reason", { length: 20 }),

  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const medgemmaSuggestions = pgTable(
  "medgemma_suggestions",
  {
    // The demo visitor's space this row belongs to (lib/demo/spaces.ts); null everywhere else.
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    // Which request: "triage_specialty" for now.
    request: varchar("request", { length: 40 }).notNull(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    // sha-256 of the fields sent and the list offered: details that change hide the row.
    fingerprint: varchar("fingerprint", { length: 64 }).notNull(),
    // "suggested", "needs_person" (form too thin, or the model said not sure) or "no_answer".
    state: varchar("state", { length: 20 }).notNull(),
    // needs_person: "too_thin" | "not_sure"; no_answer: "empty" | "error" | "timeout".
    why: varchar("why", { length: 20 }),
    // Up to three names from the organization's list, best first.
    suggestions: jsonb("suggestions").$type<string[]>().default(sql`'[]'::jsonb`).notNull(),
    // One short reason for the first (12 words at most).
    reason: text("reason"),
    // The model's own 0-100 for the first name. Stored, never shown as a number (MGT7).
    confidence: integer("confidence"),
    model: varchar("model", { length: 200 }),
    runsOn: varchar("runs_on", { length: 20 }),
    // "batch" or "suggest_now".
    source: varchar("source", { length: 20 }).notNull(),
    attempts: integer("attempts").default(1).notNull(),
    durationMs: integer("duration_ms"),
    madeAt: timestamp("made_at", { withTimezone: true }).defaultNow().notNull(),
    // What a person did: "taken", "changed" or "ignored"; null while it waits.
    outcome: varchar("outcome", { length: 20 }),
    outcomeSpecialty: text("outcome_specialty"),
    outcomeBy: uuid("outcome_by").references(() => users.id, { onDelete: "set null" }),
    outcomeAt: timestamp("outcome_at", { withTimezone: true }),
  },
  (t) => ({
    patientIdx: index("medgemma_suggestions_patient_idx").on(t.patientId, t.madeAt),
    outcomeIdx: index("medgemma_suggestions_request_outcome_idx").on(t.request, t.outcome),
  }),
);

export type MedgemmaSettingsRow = typeof medgemmaSettings.$inferSelect;
export type MedgemmaSuggestionRow = typeof medgemmaSuggestions.$inferSelect;
