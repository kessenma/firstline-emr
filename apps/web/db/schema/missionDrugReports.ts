// apps/web/db/schema/missionDrugReports.ts
//
// Drugs on a mission, the page for local staff (docs/features/anesthesia/drugs-on-a-mission,
// phase DR5): a link a keeper of a mission's drugs sheet makes for one named person outside the
// organization, and the report that person sends through it. Both tables stay on the server:
// neither is in a sync rule, and neither is backed up (a link lives for days, and what a keeper
// took from a report is on the sheet and in its history).
//
// A report is what someone outside typed. Nothing of it is on the sheet until a person who
// keeps the sheet takes it, and no number here is added to, compared with or sorted beside any
// other by the database.
import { index, integer, jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { demoSpace } from "./demoSpace";
import { missions } from "./missions";
import { users } from "./users";

const at = (name: string) => timestamp(name, { withTimezone: true });

/** One line of a report as it was sent: the row it answers, and what the sender was shown beside it. */
export interface StoredReportLine {
  rowId: string;
  name: string;
  strength: string | null;
  onSite: "yes" | "no" | "not_known";
  /** Only for a row that had a count unit when it was sent; `unit` is that unit. */
  amount: number | null;
  unit: string | null;
  note: string | null;
}

/** A name the sender added: a note, never a number. */
export interface StoredReportAddedName {
  name: string;
  note: string | null;
}

/** What one send held. */
export interface StoredReport {
  lines: StoredReportLine[];
  added: StoredReportAddedName[];
}

/** A send that a later one took the place of, as the record of use keeps it. */
export interface StoredEarlierSend extends StoredReport {
  senderName: string | null;
  senderRole: string | null;
  sentAt: string | null;
}

export type DrugReportState = "open" | "sent" | "taken" | "set_aside" | "ended";

/** One row per link. A second send takes the place of `lines`; the earlier one goes to the record of use. */
export const missionDrugReports = pgTable(
  "mission_drug_reports",
  {
    demoSpace: demoSpace(),
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id").references(() => missions.id, { onDelete: "cascade" }),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    // A digest of the link's random id. The id itself is shown once, to the person who made the link.
    linkHash: text("link_hash").notNull().unique("mission_drug_reports_link"),
    // A salted digest of the six-digit code, as the prescription pages keep theirs. The code is never stored.
    codeHash: text("code_hash").notNull(),
    codeSalt: text("code_salt").notNull(),
    forName: varchar("for_name", { length: 120 }).notNull(),
    forRole: varchar("for_role", { length: 80 }),
    madeById: uuid("made_by_id").references(() => users.id, { onDelete: "set null" }),
    madeByName: text("made_by_name"),
    madeAt: at("made_at").defaultNow().notNull(),
    expiresAt: at("expires_at").notNull(),
    endedAt: at("ended_at"),
    // The check's counters: this link's own, apart from every prescription's.
    consecutiveFailures: integer("consecutive_failures").default(0).notNull(),
    lifetimeFailures: integer("lifetime_failures").default(0).notNull(),
    retryAfter: at("retry_after"),
    // The last send, as sent. Text is text: nothing here is markup.
    lines: jsonb("lines").$type<StoredReport>(),
    senderName: varchar("sender_name", { length: 120 }),
    senderRole: varchar("sender_role", { length: 80 }),
    sentAt: at("sent_at"),
    sendCount: integer("send_count").default(0).notNull(),
    // Which lines of the last send a keeper took, and when: "row:<id>" or "added:<position>".
    taken: jsonb("taken").$type<Record<string, { at: string; byName: string | null }>>(),
    state: varchar("state", { length: 16 }).$type<DrugReportState>().default("open").notNull(),
    reviewedById: uuid("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
    reviewedByName: text("reviewed_by_name"),
    reviewedAt: at("reviewed_at"),
  },
  (t) => [index("mission_drug_reports_scope_idx").on(t.scopeKey, t.madeAt)],
);

export type DrugReportAttemptKind = "opened" | "failed" | "sent" | "refused";

/** The record of use: each try of the code and each send, with the address as a keyed digest only. */
export const missionDrugReportAttempts = pgTable(
  "mission_drug_report_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .references(() => missionDrugReports.id, { onDelete: "cascade" })
      .notNull(),
    at: at("at").defaultNow().notNull(),
    ipHash: text("ip_hash"),
    what: varchar("what", { length: 16 }).$type<DrugReportAttemptKind>().notNull(),
    // With `sent`: the send this one took the place of, as it was sent.
    earlier: jsonb("earlier").$type<StoredEarlierSend>(),
  },
  (t) => [index("mission_drug_report_attempts_report_idx").on(t.reportId, t.at), index("mission_drug_report_attempts_ip_idx").on(t.ipHash, t.at)],
);

export type MissionDrugReportDb = typeof missionDrugReports.$inferSelect;
export type MissionDrugReportAttemptDb = typeof missionDrugReportAttempts.$inferSelect;
