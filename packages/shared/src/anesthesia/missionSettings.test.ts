// packages/shared/src/anesthesia/missionSettings.test.ts
// A mission's Anesthesia settings: the defaults, reading a stored row from the server or from a
// phone, and a change that can carry the five settings and nothing else.
import { describe, expect, test } from 'bun:test';
import { DRAFT_LABEL } from './catalog';
import { HANDOFF_DESTINATIONS } from './handoffs';
import {
  MISSION_ANESTHESIA_LIMITS,
  RECOVERY_ROUND_MINUTES,
  RECOVERY_ROUND_MINUTES_NOTE,
  SHEET_KEEPERS,
  builtInDestinations,
  destinationKeyFromLabel,
  destinationsInForce,
  mergeMissionAnesthesiaSettings,
  missionAnesthesiaDefaults,
  missionAnesthesiaSettingsOf,
  validateMissionAnesthesiaSettings,
} from './missionSettings';

describe('the defaults', () => {
  test('a mission without a row: no worked-out figure, the last round shown, 15 minutes, the built-in places, the lead keeps the sheet', () => {
    expect(missionAnesthesiaDefaults()).toEqual({
      dripFigure: false,
      listLastRound: true,
      recoveryRoundMinutes: 15,
      destinations: [],
      sheetKeepers: 'lead',
    });
    expect(RECOVERY_ROUND_MINUTES_NOTE).toBe(DRAFT_LABEL);
    expect([...SHEET_KEEPERS]).toEqual(['lead', 'anesthesia_staff']);
  });

  test('each call gives its own list', () => {
    const a = missionAnesthesiaDefaults();
    a.destinations.push({ key: 'x', label: 'X' });
    expect(missionAnesthesiaDefaults().destinations).toEqual([]);
  });

  test('an empty list of places means the built-in one', () => {
    expect(destinationsInForce(null).map((d) => d.key)).toEqual([...HANDOFF_DESTINATIONS]);
    expect(destinationsInForce({ destinations: [] })).toEqual(builtInDestinations());
    expect(destinationsInForce({ destinations: [{ key: 'ward', label: 'Ward B' }] })).toEqual([{ key: 'ward', label: 'Ward B' }]);
  });
});

describe('reading a stored row', () => {
  test('the server row', () => {
    expect(
      missionAnesthesiaSettingsOf({
        dripFigure: true,
        listLastRound: false,
        recoveryRoundMinutes: 30,
        destinations: [{ key: 'ward', label: 'Ward' }],
        sheetKeepers: 'anesthesia_staff',
      }),
    ).toEqual({
      dripFigure: true,
      listLastRound: false,
      recoveryRoundMinutes: 30,
      destinations: [{ key: 'ward', label: 'Ward' }],
      sheetKeepers: 'anesthesia_staff',
    });
  });

  test('a phone row: column names, 0 and 1, the list as JSON text', () => {
    expect(
      missionAnesthesiaSettingsOf({
        drip_figure: 1,
        list_last_round: 0,
        recovery_round_minutes: 20,
        destinations: '[{"key":"home","label":"Home"}]',
        sheet_keepers: 'lead',
      }),
    ).toEqual({
      dripFigure: true,
      listLastRound: false,
      recoveryRoundMinutes: 20,
      destinations: [{ key: 'home', label: 'Home' }],
      sheetKeepers: 'lead',
    });
  });

  test('no row, and values that do not read, give the defaults', () => {
    const d = missionAnesthesiaDefaults();
    expect(missionAnesthesiaSettingsOf(null)).toEqual(d);
    expect(missionAnesthesiaSettingsOf(undefined)).toEqual(d);
    expect(
      missionAnesthesiaSettingsOf({ dripFigure: 'maybe', recoveryRoundMinutes: 500, destinations: '{not json', sheetKeepers: 'everyone' }),
    ).toEqual(d);
  });
});

describe('a change', () => {
  test('takes any of the five, and leaves the rest out', () => {
    expect(validateMissionAnesthesiaSettings({ dripFigure: true })).toEqual({ ok: true, value: { dripFigure: true } });
    expect(validateMissionAnesthesiaSettings({ missionId: 'm', list_last_round: 0, recovery_round_minutes: '10', sheet_keepers: 'anesthesia_staff' })).toEqual({
      ok: true,
      value: { listLastRound: false, recoveryRoundMinutes: 10, sheetKeepers: 'anesthesia_staff' },
    });
    expect(validateMissionAnesthesiaSettings({})).toEqual({ ok: true, value: {} });
  });

  test('refuses a field that is not a setting, so no dose, rate or limit can ride along', () => {
    for (const key of ['dose', 'rate', 'maxDose', 'limit', 'mgPerKg', 'defaultRate', 'clearance']) {
      const r = validateMissionAnesthesiaSettings({ dripFigure: true, [key]: 5 });
      expect(r).toEqual({ ok: false, errors: [`${key} is not one of the settings.`] });
    }
  });

  test('minutes between rounds: a whole number inside the draft bounds', () => {
    const { min, max } = RECOVERY_ROUND_MINUTES;
    expect(validateMissionAnesthesiaSettings({ recoveryRoundMinutes: min }).ok).toBe(true);
    expect(validateMissionAnesthesiaSettings({ recoveryRoundMinutes: max }).ok).toBe(true);
    for (const v of [min - 1, max + 1, 7.5, 'often', null]) {
      expect(validateMissionAnesthesiaSettings({ recoveryRoundMinutes: v }).ok).toBe(false);
    }
  });

  test('true or false, a known keeper', () => {
    expect(validateMissionAnesthesiaSettings({ dripFigure: 'yes' }).ok).toBe(false);
    expect(validateMissionAnesthesiaSettings({ sheetKeepers: 'everyone' }).ok).toBe(false);
    expect(validateMissionAnesthesiaSettings([]).ok).toBe(false);
  });

  test('places: a built-in key keeps its key, an added place gets one from its label', () => {
    const r = validateMissionAnesthesiaSettings({
      destinations: [{ key: 'ward', label: 'Ward 2' }, { label: 'Burns unit' }, { key: 'home' }, { label: 'Burns Unit!' }],
    });
    expect(r).toEqual({
      ok: true,
      value: {
        destinations: [
          { key: 'ward', label: 'Ward 2' },
          { key: 'burns_unit', label: 'Burns unit' },
          { key: 'home', label: 'Home' },
          { key: 'burns_unit_2', label: 'Burns Unit!' },
        ],
      },
    });
    expect(validateMissionAnesthesiaSettings({ destinations: [] })).toEqual({ ok: true, value: { destinations: [] } });
  });

  test('places: refused when not a list, without a label, twice, too many or with a key that is not one', () => {
    expect(validateMissionAnesthesiaSettings({ destinations: 'ward' }).ok).toBe(false);
    expect(validateMissionAnesthesiaSettings({ destinations: [{ key: 'burns' }] }).ok).toBe(false);
    expect(validateMissionAnesthesiaSettings({ destinations: [{ key: 'ward' }, { key: 'ward', label: 'Again' }] }).ok).toBe(false);
    expect(validateMissionAnesthesiaSettings({ destinations: [{ key: 'Burns Unit', label: 'Burns unit' }] }).ok).toBe(false);
    const many = Array.from({ length: MISSION_ANESTHESIA_LIMITS.destinationsMax + 1 }, (_, i) => ({ label: `Place ${i}` }));
    expect(validateMissionAnesthesiaSettings({ destinations: many }).ok).toBe(false);
  });

  test('a key from a label', () => {
    expect(destinationKeyFromLabel('Burns unit', [])).toBe('burns_unit');
    expect(destinationKeyFromLabel('Burns unit', ['burns_unit', 'burns_unit_2'])).toBe('burns_unit_3');
    expect(destinationKeyFromLabel('!!!', [])).toBe('place');
  });

  test('applied on top of what is stored', () => {
    const stored = { ...missionAnesthesiaDefaults(), recoveryRoundMinutes: 30, destinations: [{ key: 'ward', label: 'Ward' }] };
    expect(mergeMissionAnesthesiaSettings(stored, { dripFigure: true })).toEqual({ ...stored, dripFigure: true });
    expect(mergeMissionAnesthesiaSettings(null, { sheetKeepers: 'anesthesia_staff' })).toEqual({
      ...missionAnesthesiaDefaults(),
      sheetKeepers: 'anesthesia_staff',
    });
    expect(mergeMissionAnesthesiaSettings(stored, { destinations: [] }).destinations).toEqual([]);
  });
});
