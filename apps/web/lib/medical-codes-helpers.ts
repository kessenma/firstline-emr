// lib/medical-codes-helpers.ts
//
// CPT code helpers. ICD-10-CM moved to `code_concepts` (OpenEMR plan, D16): search it with
// lib/codes/search.ts and load it with scripts/load-codes.ts. CPT can't be bundled (AMA licence),
// so `cpt_codes` stays as it is.
import { db } from '@/db';
import { cptCodes, type CPTCode } from '@/db/schema';
import { or, ilike, sql } from 'drizzle-orm';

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

export async function getCPTCodesCount(): Promise<number> {
  const [result] = await db
    .select({ count: sql<number>`count(*)` })
    .from(cptCodes);

  return Number(result?.count || 0);
}
