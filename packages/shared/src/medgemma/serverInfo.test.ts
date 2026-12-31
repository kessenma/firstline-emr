// What a server says about MedGemma and what a button does with it (docs/features/medgemma,
// D3, D4, MG4), and the admin's settings patch.
import { describe, expect, test } from 'bun:test';
import {
  MEDGEMMA_OFF,
  medgemmaButtonState,
  readMedGemmaSettingsPatch,
  type MedGemmaServerInfo,
} from './serverInfo';

const on = (over: Partial<MedGemmaServerInfo> = {}): MedGemmaServerInfo => ({
  available: true,
  hidden: false,
  features: ['triage_specialty'],
  suggestNow: false,
  nextRunAt: null,
  ...over,
});

describe('medgemmaButtonState', () => {
  test('nothing connected: greyed (with the docs link), for every request', () => {
    expect(medgemmaButtonState(MEDGEMMA_OFF, null)).toBe('greyed');
    expect(medgemmaButtonState(MEDGEMMA_OFF, 'triage_specialty')).toBe('greyed');
    expect(medgemmaButtonState(undefined, 'triage_specialty')).toBe('greyed');
  });

  test('the admin switch hides every button, connected or not', () => {
    expect(medgemmaButtonState({ ...MEDGEMMA_OFF, hidden: true }, null)).toBe('hidden');
    expect(medgemmaButtonState(on({ hidden: true }), 'triage_specialty')).toBe('hidden');
  });

  test('connected: a built request is on while switched on, off while switched off', () => {
    expect(medgemmaButtonState(on(), 'triage_specialty')).toBe('on');
    expect(medgemmaButtonState(on({ features: [] }), 'triage_specialty')).toBe('off');
  });

  test('connected: a request not built yet says so', () => {
    expect(medgemmaButtonState(on(), null)).toBe('later');
  });
});

describe('readMedGemmaSettingsPatch', () => {
  test('takes the five settings with their allowed values', () => {
    expect(
      readMedGemmaSettingsPatch({ runsOn: 'this_server', scheduleHours: 6, suggestNowFast: true, triageSpecialtyOn: false, hideButtons: true }),
    ).toEqual({
      ok: true,
      value: { runsOn: 'this_server', scheduleHours: 6, suggestNowFast: true, triageSpecialtyOn: false, hideButtons: true },
    });
  });

  test('refuses an outside service, other schedules, unknown keys, non-booleans and nothing', () => {
    expect(readMedGemmaSettingsPatch({ runsOn: 'outside' }).ok).toBe(false);
    expect(readMedGemmaSettingsPatch({ scheduleHours: 2 }).ok).toBe(false);
    expect(readMedGemmaSettingsPatch({ scheduleHours: '1' }).ok).toBe(false);
    expect(readMedGemmaSettingsPatch({ url: 'http://x' }).ok).toBe(false);
    expect(readMedGemmaSettingsPatch({ hideButtons: 'yes' }).ok).toBe(false);
    expect(readMedGemmaSettingsPatch({}).ok).toBe(false);
    expect(readMedGemmaSettingsPatch(null).ok).toBe(false);
    expect(readMedGemmaSettingsPatch([]).ok).toBe(false);
  });
});
