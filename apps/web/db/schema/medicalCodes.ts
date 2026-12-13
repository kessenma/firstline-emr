// db/schema/medicalCodes.ts
import { sql } from 'drizzle-orm';
import { pgTable, uuid, varchar, text, timestamp, index, uniqueIndex } from 'drizzle-orm/pg-core';

// Code lists (ICD-10-CM first; RxNorm and LOINC later), one row per system + code.
// Reference data that ships with the app: server-only, not synced, not backed up.
export const codeConcepts = pgTable(
  'code_concepts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // FHIR system URI, e.g. http://hl7.org/fhir/sid/icd-10-cm
    system: text('system').notNull(),
    // As published, with the dot (E11.9).
    code: varchar('code', { length: 64 }).notNull(),
    display: text('display').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('code_concepts_system_code_unique').on(table.system, table.code),
    index('code_concepts_display_search_idx').using(
      'gin',
      sql`to_tsvector('simple', ${table.display})`,
    ),
  ]
);

// Old ICD-10 table. Its rows were copied into code_concepts (migration 0054) and nothing reads
// it any more; it is dropped with the old history columns (OpenEMR plan, Phase 5b) so a release
// still running during a deploy doesn't lose its search.
export const icd10Codes = pgTable(
  'icd10_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: varchar('code', { length: 10 }).notNull(),
    description: varchar('description', { length: 1000 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    codeIdx: index('icd10_codes_code_idx').on(table.code),
    descriptionIdx: index('icd10_codes_description_idx').on(table.description),
  })
);

// CPT Codes table
export const cptCodes = pgTable(
  'cpt_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: varchar('code', { length: 10 }).notNull(),
    description: varchar('description', { length: 1000 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    codeIdx: index('cpt_codes_code_idx').on(table.code),
    descriptionIdx: index('cpt_codes_description_idx').on(table.description),
  })
);

// Types for TypeScript
export type CodeConcept = typeof codeConcepts.$inferSelect;
export type NewCodeConcept = typeof codeConcepts.$inferInsert;
export type CPTCode = typeof cptCodes.$inferSelect;
export type NewCPTCode = typeof cptCodes.$inferInsert;
