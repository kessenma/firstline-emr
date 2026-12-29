// The phone's row reader and a case whose staffing mode and monitors are not stored (a case the
// case list planned, or one started from it before anyone chose them). One shared file answers
// for such a case, packages/shared/src/anesthesia/caseShape.ts, and the reader goes through it
// (utils/anesthesia/rows.ts). Held here:
// - the reader gives the same mode and monitors as it did before the move, for every kind of row;
// - it also says whether each was chosen, which it did not before;
// - the words a person reads never borrow the rules' answer: no mode reads "Staffing not chosen
//   yet", not "Anesthesia provider present".
import {
  MONITORS,
  STAFFING_NOT_CHOSEN_LABEL,
  UNCHOSEN_STAFFING_MODE,
  caseShape,
  emptyMonitors,
  staffingLabel,
  staffingLabelOfCase,
  staffingLine,
  staffingLineOfCase,
  type Monitors,
  type StaffingMode,
} from '@firstline/shared/anesthesia';
import { monitors } from '@firstline/shared/anesthesia/testing';
import { caseFromRow, staffingAsStored, toAnesCase, type Row } from '../anesthesia/rows';

/** What the reader did before it read through caseShape, kept here word for word to compare with. */
function before(row: Row): { staffingMode: StaffingMode; monitors: Monitors } {
  const modes: readonly StaffingMode[] = ['provider', 'surgeon_led', 'local_only'];
  let raw: Record<string, { inUse?: unknown; reason?: unknown }> = {};
  const v = row.monitors;
  if (v !== null && typeof v === 'object') raw = v as typeof raw;
  else if (typeof v === 'string' && v !== '') {
    try {
      const parsed = JSON.parse(v) as unknown;
      if (parsed !== null && typeof parsed === 'object') raw = parsed as typeof raw;
    } catch {
      raw = {};
    }
  }
  const out = emptyMonitors();
  for (const m of MONITORS) {
    const state = raw[m.key];
    if (state && typeof state === 'object') {
      out[m.key] = { inUse: state.inUse === true, reason: typeof state.reason === 'string' ? state.reason : '' };
    }
  }
  return { staffingMode: modes.find((m) => m === row.staffing_mode) ?? 'provider', monitors: out };
}

const base = { id: 'case-1', patient_id: 'patient-1' };
const stored = JSON.stringify(monitors('pulse_oximeter', 'bp_cuff'));

const ROWS: Record<string, Row> = {
  'planned: neither stored': { ...base, status: 'planned', staffing_mode: null, monitors: null },
  'neither column delivered': { ...base },
  'both stored': { ...base, staffing_mode: 'surgeon_led', monitors: stored, no_separate_watcher: 1 },
  'local only, monitors as an object': { ...base, staffing_mode: 'local_only', monitors: monitors('ecg') },
  'mode stored, monitors not': { ...base, staffing_mode: 'provider', monitors: null },
  'monitors stored, mode not': { ...base, staffing_mode: null, monitors: stored },
  'a mode this app does not know': { ...base, staffing_mode: 'robot', monitors: stored },
  'monitors that cannot be read': { ...base, staffing_mode: 'provider', monitors: '{broken' },
  'monitors with a part missing and a part wrong': { ...base, staffing_mode: 'provider', monitors: '{"ecg":{"inUse":true,"reason":5},"bp_cuff":3}' },
  'monitors stored as an empty text': { ...base, staffing_mode: 'provider', monitors: '' },
  'monitors stored as a list': { ...base, staffing_mode: 'provider', monitors: '[]' },
  'monitors stored as an empty object': { ...base, staffing_mode: 'provider', monitors: '{}' },
};

describe('the phone’s row reader reads a case through caseShape', () => {
  test.each(Object.entries(ROWS))('%s: the same mode and monitors as before the move', (_name, row) => {
    const read = caseFromRow(row)!;
    expect({ staffingMode: read.staffingMode, monitors: read.monitors }).toEqual(before(row));
    // The older screens get the same two.
    expect(toAnesCase(read).staffingMode).toBe(read.staffingMode);
    expect(toAnesCase(read).monitors).toEqual(read.monitors);
  });

  test('a case with neither stored reads what caseShape answers, and says that neither was chosen', () => {
    const read = caseFromRow(ROWS['planned: neither stored'])!;
    const answer = caseShape({ staffingMode: null, monitors: null });
    expect(read.staffingMode).toBe(UNCHOSEN_STAFFING_MODE);
    expect(read.monitors).toEqual(answer.monitors);
    expect(read.staffingChosen).toBe(false);
    expect(read.monitorsAnswered).toBe(false);
    for (const m of MONITORS) expect(read.monitors[m.key]).toEqual({ inUse: false, reason: '' });
  });

  test('a case with both stored says so, and keeps them as stored', () => {
    const read = caseFromRow(ROWS['both stored'])!;
    expect(read).toMatchObject({ staffingMode: 'surgeon_led', staffingChosen: true, monitorsAnswered: true });
    expect(read.monitors).toEqual(monitors('pulse_oximeter', 'bp_cuff'));
  });

  test('one can be stored without the other', () => {
    expect(caseFromRow(ROWS['mode stored, monitors not'])).toMatchObject({ staffingChosen: true, monitorsAnswered: false });
    expect(caseFromRow(ROWS['monitors stored, mode not'])).toMatchObject({ staffingChosen: false, monitorsAnswered: true });
    // A mode this app does not know, and monitors it cannot read, count as not chosen.
    expect(caseFromRow(ROWS['a mode this app does not know'])?.staffingChosen).toBe(false);
    expect(caseFromRow(ROWS['monitors that cannot be read'])?.monitorsAnswered).toBe(false);
  });

  test('each case gets monitors of its own: changing one changes no other', () => {
    const a = caseFromRow(ROWS['planned: neither stored'])!;
    const b = caseFromRow(ROWS['planned: neither stored'])!;
    a.monitors.ecg.inUse = true;
    expect(b.monitors.ecg.inUse).toBe(false);
  });
});

describe('the staffing in words, on the phone', () => {
  test('no mode stored: "Staffing not chosen yet", never the mode the rules count with', () => {
    const read = caseFromRow(ROWS['planned: neither stored'])!;
    expect(staffingLabelOfCase(staffingAsStored(read))).toBe(STAFFING_NOT_CHOSEN_LABEL);
    expect(staffingLineOfCase(staffingAsStored(read))).toBe(STAFFING_NOT_CHOSEN_LABEL);
    expect(staffingLabelOfCase(staffingAsStored(read))).not.toBe(staffingLabel(UNCHOSEN_STAFFING_MODE));
    expect(STAFFING_NOT_CHOSEN_LABEL).toBe('Staffing not chosen yet');
  });

  test('a stored mode reads as the catalog words it, with and without a separate watcher', () => {
    const alone = caseFromRow(ROWS['both stored'])!;
    expect(staffingLabelOfCase(staffingAsStored(alone))).toBe(staffingLabel('surgeon_led', { noSeparateWatcher: true }));
    expect(staffingLineOfCase(staffingAsStored(alone))).toBe(staffingLine('surgeon_led', { noSeparateWatcher: true }));
    const provider = caseFromRow(ROWS['mode stored, monitors not'])!;
    expect(staffingLabelOfCase(staffingAsStored(provider))).toBe('Anesthesia provider present');
  });

  test('a case built by hand, without the mark, reads as chosen', () => {
    expect(staffingAsStored({ staffingMode: 'local_only', noSeparateWatcher: false })).toEqual({ staffingMode: 'local_only', noSeparateWatcher: false });
  });
});
