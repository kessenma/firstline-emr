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
  infusionsOf,
  rowFor,
  type CaseDose,
  type CaseInfusionStep,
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

/**
 * The drug's row of the organization's own table when it was saved but can't be read any more
 * (a number such as 2,500 that could mean 2.5 or 2500), or null.
 */
function unreadableRowFor(table: LimitTable | null, dose: Drug): string | null {
  const key = canonicalDrugKey(dose);
  return table?.unreadable?.find((u) => u.key === key)?.name ?? null;
}

const UNREADABLE = (name: string) => `Your own table's row for ${name.toLowerCase()} can't be read. An admin can type it again as a plain number.`;

/** Said on the dose form and on the read-back, for the dose being entered. */
export function doseNotCheckedLine(table: LimitTable | null, dose: Drug): string | null {
  const unreadable = unreadableRowFor(table, dose);
  if (unreadable) return `${UNREADABLE(unreadable)} This dose is not checked.`;
  const name = localAnestheticWithoutRow(table, dose);
  return name ? t('The limit table in use has no row for {drug}. This dose is not checked.', { drug: name.toLowerCase() }) : null;
}

/**
 * Said with the case's limit check (Now, the watcher's screen, the summary): one line for each
 * such drug among the doses on the record, in the order first charted. Struck entries are left out.
 */
export function dosesNotCheckedLines(table: LimitTable | null, doses: readonly (Drug & Pick<CaseDose, 'status'>)[]): string[] {
  const lines: string[] = [];
  // One line per drug: told apart by the drug's stored name, never by the translated line.
  const said = new Set<string>();
  for (const dose of active(doses)) {
    const unreadable = unreadableRowFor(table, dose);
    const name = unreadable ? null : localAnestheticWithoutRow(table, dose);
    const key = unreadable ? `unreadable:${unreadable.toLowerCase()}` : name ? `no-row:${name.toLowerCase()}` : null;
    if (key === null || said.has(key)) continue;
    said.add(key);
    lines.push(
      unreadable
        ? `${UNREADABLE(unreadable)} Its doses are not checked.`
        : t('The limit table in use has no row for {drug}. Its doses are not checked.', { drug: (name as string).toLowerCase() }),
    );
  }
  return lines;
}

/**
 * Drips do not feed the limit check (plan D19): the check's own arithmetic is not touched and
 * counts doses only. This says so in one line, with how many drips of a drug in the table it
 * left out. Null while the check is off or the case has no such drip. Struck entries do not
 * count; a stopped drip counts like a running one.
 */
export function dripsLeftOutLine(table: LimitTable | null, steps: readonly CaseInfusionStep[]): string | null {
  if (!table) return null;
  const n = infusionsOf(steps).filter((drip) => {
    const first = drip.start ?? drip.rates[0] ?? drip.stops[0];
    return rowFor(table, { drug: drip.drug, drugKey: first?.drugKey ?? null }) !== null;
  }).length;
  if (n === 0) return null;
  return `Drips are not counted by this check. ${n} ${n === 1 ? 'drip' : 'drips'} of a drug in this table ${n === 1 ? 'is' : 'are'} left out.`;
}
