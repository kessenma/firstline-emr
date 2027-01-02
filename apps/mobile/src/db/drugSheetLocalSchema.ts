// apps/mobile/src/db/drugSheetLocalSchema.ts
/**
 * What this phone keeps beside a mission's drugs sheet (docs/features/anesthesia/
 * drugs-on-a-mission, phase DR3). Both tables are local only: nothing here is synced or
 * uploaded, and no server table changes for them. The sheet's own rows are the synced table
 * `mission_drug_sheet_rows` (anesthesiaRound2Schema.ts).
 *
 * drug_sheet_typed   one row per part of a sheet row this phone changed and has not sent yet
 *                    (id `<row id>:<part>`): the part as the person last saw it before they
 *                    changed it, the count unit they saw beside a number, and when they typed.
 *                    The upload sends these with the part (services/powersync/
 *                    drugSheetUpload.ts) and removes the row once the server has answered.
 * drug_sheet_said    what the server said that the screen keeps showing: a change it refused
 *                    and a number typed in a unit the row no longer has (both with what was
 *                    typed, so it can be typed again), and the day's lines where two people
 *                    changed the same part (id `<row id>:clashes`).
 *
 * Text only: a typed value is kept as JSON exactly as it was typed. Nothing is worked out here.
 */
import { column, Table } from '@powersync/react-native';

const drug_sheet_typed = new Table(
  {
    row_id: column.text,
    scope_key: column.text, // the mission id, or 'org'
    part: column.text, // 'on_site' | 'needed' | 'row'
    seen: column.text, // JSON: the part's values as the person last saw them
    unit: column.text, // the row's count unit as the person saw it
    typed_at: column.text, // ISO timestamp, by this phone's clock
  },
  { localOnly: true, indexes: { row_idx: ['row_id'] } },
);

const drug_sheet_said = new Table(
  {
    row_id: column.text,
    scope_key: column.text, // the mission id, or 'org'
    part: column.text, // the part it is about; null for the day's clashes
    kind: column.text, // 'refused' | 'unit_changed' | 'clashes'
    typed: column.text, // JSON: what was typed (values, unit, typedAt); null for clashes
    answer: column.text, // JSON: the server's sentence and status, the unit now, or the lines
    at: column.text, // ISO timestamp: when the server answered
  },
  { localOnly: true, indexes: { row_idx: ['row_id'] } },
);

/** Local-only: never uploaded, needs no upload route. */
export const drugSheetLocalTables = { drug_sheet_typed, drug_sheet_said };
