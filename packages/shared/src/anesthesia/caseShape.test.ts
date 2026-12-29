// packages/shared/src/anesthesia/caseShape.test.ts
// What a reader reads of a case's staffing mode and monitors while the case list planned it
// and both are still null. The answers are the ones the web's readers gave before this file
// existed; the tests hold them.
import { describe, expect, test } from 'bun:test';
import {
  MONITORS,
  NO_SEPARATE_WATCHER,
  STAFFING_MODES,
  STAFFING_NOT_CHOSEN_LABEL,
  emptyMonitors,
  staffingLabel,
  staffingLine,
  templateByKey,
} from './catalog';
import {
  UNCHOSEN_STAFFING_MODE,
  caseShape,
  monitorsAnswered,
  monitorsOrNone,
  staffingChosen,
  staffingLabelOfCase,
  staffingLineOfCase,
} from './caseShape';
import { missingList } from './missing';
import { at, monitors, record } from './testing/fixtures';
import type { Monitors, StaffingMode } from './types';

describe('a case with no staffing mode and no monitors yet', () => {
  test('the rules count with a provider present and no monitor in use', () => {
    for (const planned of [{ staffingMode: null, monitors: null }, {}, { staffingMode: undefined, monitors: undefined }]) {
      const shape = caseShape(planned);
      expect(shape.staffingMode).toBe('provider');
      expect(shape.monitors).toEqual(emptyMonitors());
      expect(shape.staffingChosen).toBe(false);
      expect(shape.monitorsAnswered).toBe(false);
    }
    expect(UNCHOSEN_STAFFING_MODE).toBe('provider');
  });

  test('every monitor is there, not in use and with no reason', () => {
    const shape = caseShape({ staffingMode: null, monitors: null });
    expect(Object.keys(shape.monitors).sort()).toEqual(MONITORS.map((m) => m.key).sort());
    for (const m of MONITORS) expect(shape.monitors[m.key]).toEqual({ inUse: false, reason: '' });
  });

  test('each answer is its own object: changing one changes no other', () => {
    const first = caseShape({});
    first.monitors.ecg.inUse = true;
    expect(caseShape({}).monitors.ecg.inUse).toBe(false);
    expect(monitorsOrNone(null).ecg.inUse).toBe(false);
  });

  test('a person reads that the staffing is not chosen, never that a provider is present', () => {
    expect(staffingLabelOfCase({ staffingMode: null })).toBe(STAFFING_NOT_CHOSEN_LABEL);
    expect(staffingLabelOfCase({})).toBe(STAFFING_NOT_CHOSEN_LABEL);
    expect(staffingLineOfCase({ staffingMode: null })).toBe(STAFFING_NOT_CHOSEN_LABEL);
    expect(staffingLabelOfCase({ staffingMode: null })).not.toBe(staffingLabel(UNCHOSEN_STAFFING_MODE));
    expect(STAFFING_NOT_CHOSEN_LABEL).toBe('Staffing not chosen yet');
  });

  test('the Missing list reads as for a provider with no monitor in use: one line per monitor, no rounds asked for', () => {
    const template = templateByKey('spinal')!;
    const shape = caseShape({ staffingMode: null, monitors: null });
    const missing = missingList({ anesCase: shape, template, record: record(), drugs: [], weightKg: 62, nowMs: at('15:00') });
    expect(missing.filter((m) => m.key.startsWith('monitor_reason:')).map((m) => m.key)).toEqual(
      MONITORS.map((m) => `monitor_reason:${m.key}`),
    );
    expect(missing).toEqual(
      missingList({
        anesCase: { staffingMode: 'provider', monitors: emptyMonitors() },
        template,
        record: record(),
        drugs: [],
        weightKg: 62,
        nowMs: at('15:00'),
      }),
    );
  });
});

describe('a case whose staffing mode and monitors are stored', () => {
  test('both are handed on as stored', () => {
    const stored = monitors('pulse_oximeter', 'bp_cuff');
    for (const mode of STAFFING_MODES.map((m) => m.key)) {
      const shape = caseShape({ staffingMode: mode, monitors: stored });
      expect(shape.staffingMode).toBe(mode);
      expect(shape.monitors).toBe(stored);
      expect(shape.staffingChosen).toBe(true);
      expect(shape.monitorsAnswered).toBe(true);
    }
    expect(monitorsOrNone(stored)).toBe(stored);
  });

  test('one of the two can be stored without the other', () => {
    const onlyMode = caseShape({ staffingMode: 'surgeon_led', monitors: null });
    expect(onlyMode.staffingMode).toBe('surgeon_led');
    expect(onlyMode.monitors).toEqual(emptyMonitors());
    expect([onlyMode.staffingChosen, onlyMode.monitorsAnswered]).toEqual([true, false]);

    const stored = monitors('ecg');
    const onlyMonitors = caseShape({ staffingMode: null, monitors: stored });
    expect(onlyMonitors.staffingMode).toBe('provider');
    expect(onlyMonitors.monitors).toBe(stored);
    expect([onlyMonitors.staffingChosen, onlyMonitors.monitorsAnswered]).toEqual([false, true]);
    expect(staffingChosen({ staffingMode: 'local_only' })).toBe(true);
    expect(monitorsAnswered({ monitors: stored })).toBe(true);
  });

  test('stored monitors are not tidied: what is missing in them stays missing', () => {
    const partial = { pulse_oximeter: { inUse: true, reason: '' } } as unknown as Monitors;
    expect(caseShape({ staffingMode: 'provider', monitors: partial }).monitors).toBe(partial);
    expect(monitorsOrNone(partial).ecg).toBeUndefined();
  });
});

describe('the staffing in words', () => {
  // The catalog words a mode that is chosen; a case with none is worded here alone (above:
  // "a person reads that the staffing is not chosen").
  const modes: StaffingMode[] = STAFFING_MODES.map((m) => m.key);
  const watchers = [undefined, false, true];

  test('a case with no mode reads the same with every watcher answer, and never asks the catalog', () => {
    for (const noSeparateWatcher of watchers) {
      expect(staffingLabelOfCase({ staffingMode: null, noSeparateWatcher })).toBe(STAFFING_NOT_CHOSEN_LABEL);
    }
    expect(staffingLineOfCase({ staffingMode: null, noSeparateWatcher: true })).toBe(`${STAFFING_NOT_CHOSEN_LABEL} · ${NO_SEPARATE_WATCHER}`);
  });

  test('the label and the line say what the catalog says, for every chosen mode and both watcher answers', () => {
    for (const staffingMode of modes) {
      for (const noSeparateWatcher of watchers) {
        const c = { staffingMode, noSeparateWatcher };
        expect(staffingLabelOfCase(c)).toBe(staffingLabel(staffingMode, { noSeparateWatcher }));
        expect(staffingLineOfCase(c)).toBe(staffingLine(staffingMode, { noSeparateWatcher }));
      }
    }
  });

  test('surgeon-led with nobody separate watching makes no claim of a watcher', () => {
    const alone = { staffingMode: 'surgeon_led' as const, noSeparateWatcher: true };
    expect(staffingLabelOfCase(alone)).toBe('Surgeon-led');
    expect(staffingLineOfCase(alone)).toBe(`Surgeon-led · ${NO_SEPARATE_WATCHER}`);
    expect(staffingLabelOfCase({ staffingMode: 'surgeon_led', noSeparateWatcher: false })).toBe('Surgeon-led, with a watcher');
  });
});
