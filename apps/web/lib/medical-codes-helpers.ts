// lib/medical-codes-helpers.ts
import { db } from '@/db';
import { codeConcepts, cptCodes, type CPTCode } from '@/db/schema';
import { and, eq, or, ilike, sql } from 'drizzle-orm';

/**
 * ICD-10 Code Helpers
 * ICD-10-CM lives in `code_concepts` (OpenEMR plan, D16). These keep the old return shape for
 * the existing search route until P1-G moves search to lib/codes.
 */

const ICD10CM_SYSTEM = 'http://hl7.org/fhir/sid/icd-10-cm';

export interface ICD10Code {
  id: string;
  code: string;
  description: string;
  createdAt: Date;
  updatedAt: Date;
}

const icd10Select = {
  id: codeConcepts.id,
  code: codeConcepts.code,
  description: codeConcepts.display,
  createdAt: codeConcepts.createdAt,
  updatedAt: codeConcepts.updatedAt,
};

export async function searchICD10Codes(
  query: string,
  limit: number = 50
): Promise<ICD10Code[]> {
  if (!query || query.length < 2) {
    return [];
  }

  const searchPattern = `%${query}%`;

  return db
    .select(icd10Select)
    .from(codeConcepts)
    .where(
      and(
        eq(codeConcepts.system, ICD10CM_SYSTEM),
        or(ilike(codeConcepts.code, searchPattern), ilike(codeConcepts.display, searchPattern))
      )
    )
    .orderBy(codeConcepts.code)
    .limit(limit);
}

export async function getICD10CodeByCode(code: string): Promise<ICD10Code | undefined> {
  const [result] = await db
    .select(icd10Select)
    .from(codeConcepts)
    .where(and(eq(codeConcepts.system, ICD10CM_SYSTEM), ilike(codeConcepts.code, code)))
    .limit(1);

  return result;
}

export async function createICD10Code(
  code: string,
  description: string
): Promise<ICD10Code> {
  const [newCode] = await db
    .insert(codeConcepts)
    .values({ system: ICD10CM_SYSTEM, code, display: description })
    .returning(icd10Select);

  return newCode;
}

export async function bulkCreateICD10Codes(
  codes: Array<{ code: string; description: string }>
): Promise<ICD10Code[]> {
  if (codes.length === 0) return [];

  return db
    .insert(codeConcepts)
    .values(codes.map((c) => ({ system: ICD10CM_SYSTEM, code: c.code, display: c.description })))
    .returning(icd10Select);
}

/**
 * CPT Code Helpers
 */

export async function searchCPTCodes(
  query: string,
  limit: number = 50
): Promise<CPTCode[]> {
  if (!query || query.length < 2) {
    return [];
  }

  const searchPattern = `%${query}%`;

  const results = await db
    .select({
      id: cptCodes.id,
      code: cptCodes.code,
      description: cptCodes.description,
      createdAt: cptCodes.createdAt,
      updatedAt: cptCodes.updatedAt,
    })
    .from(cptCodes)
    .where(
      or(
        ilike(cptCodes.code, searchPattern),
        ilike(cptCodes.description, searchPattern)
      )
    )
    .orderBy(cptCodes.code)
    .limit(limit);

  return results;
}

export async function getCPTCodeByCode(code: string): Promise<CPTCode | undefined> {
  const [result] = await db
    .select()
    .from(cptCodes)
    .where(ilike(cptCodes.code, code))
    .limit(1);

  return result;
}

export async function createCPTCode(
  code: string,
  description: string
): Promise<CPTCode> {
  const [newCode] = await db
    .insert(cptCodes)
    .values({
      code,
      description,
    })
    .returning();

  return newCode;
}

export async function bulkCreateCPTCodes(
  codes: Array<{ code: string; description: string }>
): Promise<CPTCode[]> {
  if (codes.length === 0) return [];

  const results = await db
    .insert(cptCodes)
    .values(codes)
    .returning();

  return results;
}

/**
 * Statistics and Counts
 */

export async function getICD10CodesCount(): Promise<number> {
  const [result] = await db
    .select({ count: sql<number>`count(*)` })
    .from(codeConcepts)
    .where(eq(codeConcepts.system, ICD10CM_SYSTEM));

  return Number(result?.count || 0);
}

export async function getCPTCodesCount(): Promise<number> {
  const [result] = await db
    .select({ count: sql<number>`count(*)` })
    .from(cptCodes);

  return Number(result?.count || 0);
}
