// apps/mobile/src/utils/anesthesia/strictLimits.ts
// The organization's own table of local anesthetic limits (LimitsView, admin → Beta features)
// keeps its numbers as typed text, and every reader (phone and web) reads them with
// `readPositive`, which turned the first comma into a point: `2,500` mg was kept as 2.5.
// Before the choice is saved, each typed number is read strictly here (i18n/typedNumbers.ts):
// a refusal names the row and the field in one sentence and nothing is saved; an accepted
// number is saved in its plain form (`٢٫٥` and `2,5` as `2.5`), which every reader reads the
// same. Pure.
import type { LimitSettings, OwnRowDraft } from '@firstline/shared/anesthesia';
import { msg, type MessageDescriptor } from '@firstline/shared/i18n';
import { strictText } from '../../i18n/typedNumbers';

/** The number fields of a row, in the order the form shows them. */
export const OWN_NUMBER_FIELDS: readonly { key: Exclude<keyof OwnRowDraft, 'name'>; label: MessageDescriptor }[] = [
  { key: 'mgPerKg', label: msg('mg per kg') },
  { key: 'maxMg', label: msg('Maximum, mg') },
  { key: 'epiMgPerKg', label: msg('With epinephrine: mg per kg') },
  { key: 'epiMaxMg', label: msg('With epinephrine: maximum, mg') },
];

/**
 * The settings with every typed number of the own table in its plain form, or the first
 * refusal. Settings that do not use the own table come back unchanged.
 */
export function strictLimitSettings(settings: LimitSettings): { ok: true; settings: LimitSettings } | { ok: false; error: string } {
  if (settings.tableId !== 'own') return { ok: true, settings };
  const rows: OwnRowDraft[] = [];
  for (const [index, row] of settings.ownRows.entries()) {
    const next: OwnRowDraft = { ...row };
    for (const f of OWN_NUMBER_FIELDS) {
      const read = strictText({ row: row.name, index, field: f.label }, row[f.key]);
      if (!read.ok) return read;
      next[f.key] = read.text;
    }
    rows.push(next);
  }
  return { ok: true, settings: { ...settings, ownRows: rows } };
}
