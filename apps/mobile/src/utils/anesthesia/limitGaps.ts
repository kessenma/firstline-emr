// apps/mobile/src/utils/anesthesia/limitGaps.ts
// A local anesthetic the limit table in use has no row for. Pure.
//
// The published tables do not list the same drugs: LoAD Calc, as its source prints it, has no
// row for bupivacaine, and the StatPearls table none for ropivacaine or levobupivacaine. A dose
// of such a drug gets no check (shared localAnestheticLimits.ts: "a drug not in the table gets
// no check"), and until now the screen said nothing, which reads as "checked and fine". These
// helpers only say so in words. They compare nothing and change no number of the check.
//
// Which drugs count as a local anesthetic here: the ones a published table of this app has a row
// for. That list comes from the tables themselves, so no drug is added by hand. A local
// anesthetic no published table lists is not known to the app and gets no notice.
import {
  PUBLISHED_TABLES,
  active,
  canonicalDrugKey,
  rowFor,
  type CaseDose,
  type LimitTable,
} from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';

type Drug = Pick<CaseDose, 'drug' | 'drugKey'>;

/** Every drug a published table has a row for, by the key a charted drug is matched by. */
const KNOWN_LOCAL_ANESTHETICS: ReadonlyMap<string, string> = new Map(
  PUBLISHED_TABLES.flatMap((table) => table.rows.map((row) => [row.key, row.name] as const)),
);

/**
 * The name of a local anesthetic that the table in use has no row for, or null: the check is
 * off (no table), the table has a row for the drug, or the drug is not one the app knows as a
 * local anesthetic.
 */
export function localAnestheticWithoutRow(table: LimitTable | null, dose: Drug): string | null {
  if (!table) return null;
  const name = KNOWN_LOCAL_ANESTHETICS.get(canonicalDrugKey(dose));
  if (!name || rowFor(table, dose)) return null;
  return name;
}

/** Said on the dose form and on the read-back, for the dose being entered. */
export function doseNotCheckedLine(table: LimitTable | null, dose: Drug): string | null {
  const name = localAnestheticWithoutRow(table, dose);
  return name ? t('The limit table in use has no row for {drug}. This dose is not checked.', { drug: name.toLowerCase() }) : null;
}

/**
 * Said with the case's limit check (Now, the watcher's screen, the summary): one line for each
 * such drug among the doses on the record, in the order first charted. Struck entries are left out.
 */
export function dosesNotCheckedLines(table: LimitTable | null, doses: readonly (Drug & Pick<CaseDose, 'status'>)[]): string[] {
  const names: string[] = [];
  for (const dose of active(doses)) {
    const name = localAnestheticWithoutRow(table, dose);
    if (name && !names.includes(name)) names.push(name);
  }
  return names.map((name) => t('The limit table in use has no row for {drug}. Its doses are not checked.', { drug: name.toLowerCase() }));
}
