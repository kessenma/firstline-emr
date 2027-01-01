// db/schema/organization.ts
//
// The organization that runs this server (one per server), its legal documents
// and the record of who agreed to which version. Plan:
// docs/features/organization-identity-plan.md. Read everything here through
// lib/org/, never directly from routes.

import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  smallint,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import type { LegalDocument } from "@firstline/shared/legal-content";
import type { ConsentCheckbox } from "@firstline/shared/org";
import type { StoredMonthNames } from "@firstline/shared/patient-utils";
import { users } from "./users";
import { patients } from "./patients";
import { telegramIntakeTokens } from "./patientIntake";

/** Object keys under `branding/` for each generated logo size. */
export type OrgLogoSizeKeys = Partial<Record<"512" | "192" | "180" | "64", string>>;

/** One extra logo (Q8, design-system Phase 9): its files and the hash its URLs carry. */
export interface OrgLogoVariant {
  hash: string;
  originalKey: string;
  /** Wide: `{ wide: key }`. Dark: the same sizes as the square logo. */
  keys: Partial<Record<"wide" | "512" | "192" | "180" | "64", string>>;
}

/**
 * The square logo's sizes at the top level (as before), plus the optional wide logo and logo
 * for dark backgrounds in the same column, so no migration was needed for them.
 */
export type OrgLogoKeys = OrgLogoSizeKeys & { wide?: OrgLogoVariant; dark?: OrgLogoVariant };

// Single row (id = 1). Null fields fall back to the product defaults.
export const organizationProfile = pgTable(
  "organization_profile",
  {
    id: smallint("id").primaryKey().default(1),
    name: varchar("name", { length: 200 }),
    shortName: varchar("short_name", { length: 40 }),
    legalName: varchar("legal_name", { length: 200 }),
    address: text("address"),
    contactEmail: varchar("contact_email", { length: 320 }),
    contactPhone: varchar("contact_phone", { length: 50 }),
    website: varchar("website", { length: 500 }),
    logoOriginalKey: text("logo_original_key"),
    logoKeys: jsonb("logo_keys").$type<OrgLogoKeys>(),
    logoHash: varchar("logo_hash", { length: 16 }),
    primaryColor: varchar("primary_color", { length: 7 }),
    secondaryColor: varchar("secondary_color", { length: 7 }),
    brandPatientPages: boolean("brand_patient_pages").default(false).notNull(),
    showPoweredBy: boolean("show_powered_by").default(true).notNull(),
    // Which offline ICD-10-CM list phones search (Q93): "common" (default) or "extended".
    phoneCodeList: varchar("phone_code_list", { length: 16 }).default("common").notNull(),
    // Who opens a mission's files besides its members and admins
    // (@firstline/shared/media canOpenMissionFiles): "open_missions" (default) or "members".
    missionFileAccess: varchar("mission_file_access", { length: 16 }).default("open_missions").notNull(),
    // Which clearances a patient needs before the status "Pre-Op / Cleared" can be set
    // (anesthesia plan D16; @firstline/shared/anesthesia webClearance.ts): "triage" (default,
    // the status works as it always has), "anesthesia" or "both". Applied only while the
    // anesthesia beta feature is on.
    surgeryClearance: varchar("surgery_clearance", { length: 16 }).default("triage").notNull(),
    // Admin "Privacy Settings" (@firstline/shared/org privacySettings.ts). How much a phone
    // push about a patient says: "minimal" (default), "standard" or "full".
    pushDetailLevel: varchar("push_detail_level", { length: 20 }).default("minimal").notNull(),
    // Phones keep chart, message thread and media screens out of screenshots (default on).
    blockScreenshots: boolean("block_screenshots").default(true).notNull(),
    // The patient's care-team lead may delete the patient as well as admins (default off).
    leadsDeletePatients: boolean("leads_delete_patients").default(false).notNull(),
    // How long the chart access record is kept, in days (null: six years,
    // DEFAULT_CHART_ACCESS_RETENTION_DAYS in @firstline/shared/care-team).
    chartAccessRetentionDays: integer("chart_access_retention_days"),
    // Who may reset someone's two-factor sign-in (@firstline/shared/2fa resetPolicy.ts):
    // "any_admin" (default), "two_admins" or "off".
    twoFactorResetPolicy: varchar("two_factor_reset_policy", { length: 16 }).default("any_admin").notNull(),
    // Which Arabic month names dates show (docs/features/languages README D22): "gulf" يناير
    // (default), "levant" كانون الثاني or "both".
    arabicMonthNames: varchar("arabic_month_names", { length: 10 }).default("gulf").notNull(),
    // Draft (machine-written) patient languages an admin switched off (README D23), by stored
    // name ("Farsi"). Empty: every draft language is on. Off: read as English for patients.
    patientLanguagesOff: jsonb("patient_languages_off").$type<string[]>().default([]).notNull(),
    // Programs groundwork (docs/features/programs/README.md, Phase 0; @firstline/shared/org
    // workStyle.ts). Dark: every default is today's behaviour and nothing reads them yet.
    // How the organisation works: "missions" (default), "programs" or "both" (D5).
    workStyle: varchar("work_style", { length: 16 }).default("missions").notNull(),
    // Its word for "mission", a key from a fixed list (D2): "mission" (default), "program",
    // "project", "deployment" or "service".
    missionWord: varchar("mission_word", { length: 16 }).default("mission").notNull(),
    // The month its quarters start, 1-12 (default 1, January; D3).
    cycleStartMonth: smallint("cycle_start_month").default(1).notNull(),
    // Its time zone, an IANA name (null: UTC, as today; D3).
    timeZone: varchar("time_zone", { length: 64 }),
    // Which month names each form's date field shows by default (open-prs board PR-Q20;
    // @firstline/shared/patient-utils monthNames.ts). Only what differs from the defaults, per
    // form: {"patient_intake": {"arabic": "ar-levant"}}. {} (default): today's names.
    monthNames: jsonb("month_names").$type<StoredMonthNames>().default({}).notNull(),
    // Anesthesia round 2 (docs/features/anesthesia/round-2/contract.md, plan D22): while on, an
    // anesthesia lead of a mission that is not completed may change the drug list and the case
    // templates. Never the limit table, the clearances or the Beta switch. Default off.
    anesthesiaLeadsEditLists: boolean("anesthesia_leads_edit_lists").default(false).notNull(),
    // Organization modules (docs/features/org-modules/README.md, D18): the preset an admin last
    // applied, "surgical", "telehealth" or "both" (@firstline/shared/modules). Null: never
    // chosen, and the organization works as Surgical missions. The module switches themselves are
    // in `org_modules`; this only says which preset filled them in.
    modulePreset: varchar("module_preset", { length: 16 }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("organization_profile_single_row", sql`${table.id} = 1`),
    check("organization_profile_work_style_check", sql`${table.workStyle} in ('missions', 'programs', 'both')`),
    check(
      "organization_profile_mission_word_check",
      sql`${table.missionWord} in ('mission', 'program', 'project', 'deployment', 'service')`,
    ),
    check("organization_profile_cycle_start_month_check", sql`${table.cycleStartMonth} between 1 and 12`),
    check(
      "organization_profile_module_preset_check",
      sql`${table.modulePreset} is null or ${table.modulePreset} in ('surgical', 'telehealth', 'both')`,
    ),
  ],
);

export const legalDocumentKindEnum = pgEnum("legal_document_kind", [
  "staff_terms",
  "staff_privacy",
  "patient_agreement",
  "patient_privacy",
]);

// One row per kind and language: the editable draft and a pointer to the
// version currently in use.
export const legalDocuments = pgTable(
  "legal_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: legalDocumentKindEnum("kind").notNull(),
    language: varchar("language", { length: 20 }).notNull(),
    draftMarkdown: text("draft_markdown").notNull().default(""),
    draftCheckboxes: jsonb("draft_checkboxes").$type<ConsentCheckbox[]>().default([]).notNull(),
    templateId: varchar("template_id", { length: 60 }),
    translationCheckedBy: uuid("translation_checked_by").references(() => users.id, {
      onDelete: "set null",
    }),
    translationCheckedAt: timestamp("translation_checked_at", { withTimezone: true }),
    // No FK: legal_document_versions references this table, and a cycle would
    // make inserts order-dependent. lib/org/legal.ts keeps it consistent.
    currentVersionId: uuid("current_version_id"),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("legal_documents_kind_language_idx").on(table.kind, table.language)],
);

// Immutable once inserted. Fixing a typo means publishing a new version.
export const legalDocumentVersions = pgTable(
  "legal_document_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .references(() => legalDocuments.id, { onDelete: "restrict" })
      .notNull(),
    version: integer("version").notNull(),
    /** Placeholders already filled in: what readers agreed to. */
    markdown: text("markdown").notNull(),
    /** The draft as published, placeholders intact, for "publish again with new details". */
    sourceMarkdown: text("source_markdown").notNull(),
    sourceCheckboxes: jsonb("source_checkboxes").$type<ConsentCheckbox[]>().default([]).notNull(),
    content: jsonb("content").$type<LegalDocument>().notNull(),
    checkboxes: jsonb("checkboxes").$type<ConsentCheckbox[]>().default([]).notNull(),
    requiresReacceptance: boolean("requires_reacceptance").default(false).notNull(),
    translationChecked: boolean("translation_checked").default(true).notNull(),
    /** English version this translation was published against (patient documents). */
    baseVersionId: uuid("base_version_id"),
    effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull(),
    publishedBy: uuid("published_by").references(() => users.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("legal_document_versions_document_version_idx").on(table.documentId, table.version),
  ],
);

// One row per patient per agreement version they accepted on the intake form.
export const patientConsents = pgTable(
  "patient_consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .references(() => patients.id, { onDelete: "cascade" })
      .notNull(),
    /** Null when the built-in agreement was shown (nothing published yet). */
    versionId: uuid("version_id").references(() => legalDocumentVersions.id, {
      onDelete: "restrict",
    }),
    /** Boilerplate id shown when versionId is null, e.g. "patient_agreement@2026-12". */
    templateId: varchar("template_id", { length: 60 }),
    /** Language shown, which may differ from the patient's when it fell back to English. */
    language: varchar("language", { length: 20 }).notNull(),
    /** Keys of the checkboxes ticked. */
    checked: jsonb("checked").$type<string[]>().default([]).notNull(),
    /**
     * True when the consent was given on a machine-written text: the language is a draft
     * patient language and the text shown was not marked checked (docs/features/languages
     * README D7, Kyle's answer to Q17).
     */
    draftText: boolean("draft_text").default(false).notNull(),
    intakeTokenId: uuid("intake_token_id").references(() => telegramIntakeTokens.id, {
      onDelete: "set null",
    }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("patient_consents_patient_idx").on(table.patientId)],
);

// One row per staff member per staff document version accepted.
export const userAgreements = pgTable(
  "user_agreements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    /** Null when the built-in document was shown (nothing published yet). */
    versionId: uuid("version_id").references(() => legalDocumentVersions.id, {
      onDelete: "restrict",
    }),
    kind: legalDocumentKindEnum("kind").notNull(),
    templateId: varchar("template_id", { length: 60 }),
    platform: varchar("platform", { length: 20 }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("user_agreements_user_version_idx").on(table.userId, table.versionId),
    index("user_agreements_user_idx").on(table.userId),
  ],
);

export type OrganizationProfileRow = typeof organizationProfile.$inferSelect;
export type LegalDocumentRow = typeof legalDocuments.$inferSelect;
export type LegalDocumentVersionRow = typeof legalDocumentVersions.$inferSelect;
export type PatientConsentRow = typeof patientConsents.$inferSelect;
export type UserAgreementRow = typeof userAgreements.$inferSelect;
