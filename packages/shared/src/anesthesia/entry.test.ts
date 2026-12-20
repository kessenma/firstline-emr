import { describe, expect, test } from 'bun:test';
import {
  ALL_STEPS,
  DRAFT_LABEL,
  DRUG_LIST,
  FLUID_KINDS,
  MONITORS,
  PROTOTYPE_BANNER,
  ROUTES,
  SPINAL_ROUTE,
  STAFFING_MODES,
  STEP_LABELS,
  STEP_MARKS,
  TEMPLATES,
  UNITS,
  drugByKey,
  emptyMonitors,
  fluidLabel,
  monitorLabel,
  staffingLabel,
  staffingLine,
  templateByKey,
  templateDrugs,
} from './catalog';
import {
  doseTotals,
  drugId,
  fluidTotals,
  formatAmount,
  perKgText,
  totalForDrug,
  totalText,
} from './totals';
import {
  doseDraftFor,
  doseDraftTyped,
  emptyDoseDraft,
  readDose,
  readFluid,
  readNote,
} from './forms';
import {
  ALL_ROUND_FIELDS,
  asksRespondsToVoice,
  emptyRoundDraft,
  lastReadingLine,
  padNumber,
  pressPad,
  readRound,
  roundFields,
  roundHints,
  roundWarnings,
} from './rounds';
import { dose, fluid, monitors, reading } from './testing/fixtures';

describe('anesthesia catalog (draft lists)', () => {
  test('the banner and the draft label read as agreed', () => {
    expect(PROTOTYPE_BANNER).toBe('Prototype. Not for real patients. Saved on this phone only.');
    expect(DRAFT_LABEL).toBe('Draft, not yet checked by a clinician');
  });

  test('a drug is a name, a unit and a route: no dose, no limit, no number to give', () => {
    for (const d of DRUG_LIST) {
      expect(Object.keys(d).filter((k) => k !== 'antibiotic').sort()).toEqual(['key', 'name', 'route', 'unit']);
      expect(UNITS).toContain(d.unit);
      expect(ROUTES).toContain(d.route);
      // The only digits allowed in a name are a product strength that is part of the name.
      if (d.key !== 'lipid_emulsion') expect(d.name).not.toMatch(/\d/);
    }
    expect(new Set(DRUG_LIST.map((d) => d.key)).size).toBe(DRUG_LIST.length);
    expect(DRUG_LIST.filter((d) => d.antibiotic).map((d) => d.key)).toEqual(['antibiotic']);
    expect(ROUTES).toContain(SPINAL_ROUTE);
  });

  test('a template holds only its name, step order, drug buttons and reminders', () => {
    expect(TEMPLATES.map((t) => t.name)).toEqual([
      'General with a tube', 'Spinal', 'Ketamine', 'Nerve block or local', 'Sedation',
    ]);
    for (const t of TEMPLATES) {
      expect(Object.keys(t).sort()).toEqual(['drugButtons', 'key', 'name', 'reminders', 'steps']);
      expect(t.steps[0]).toBe('anesthesia_start');
      expect(t.steps[t.steps.length - 1]).toBe('anesthesia_end');
      expect(new Set(t.steps).size).toBe(t.steps.length);
      for (const s of t.steps) expect(ALL_STEPS).toContain(s);
      for (const k of t.drugButtons) expect(drugByKey(k)).toBeDefined();
      expect(templateDrugs(t)).toHaveLength(t.drugButtons.length);
      // Every template carries the three checklist pauses.
      expect(t.steps.filter((s) => s.startsWith('checklist_'))).toHaveLength(3);
    }
    expect(templateByKey('spinal')?.steps).toContain('spinal');
    expect(templateByKey('nope')).toBeUndefined();
    expect(templateByKey(null)).toBeUndefined();
    expect(templateDrugs(undefined)).toEqual([]);
    expect(drugByKey(undefined)).toBeUndefined();
  });

  test('labels', () => {
    expect(STAFFING_MODES.map((m) => m.key)).toEqual(['provider', 'surgeon_led', 'local_only']);
    expect(staffingLabel('surgeon_led')).toBe('Surgeon-led, with a watcher');
    expect(staffingLabel('surgeon_led', { noSeparateWatcher: false })).toBe('Surgeon-led, with a watcher');
    // A case recorded with nobody separate watching must not claim a watcher.
    expect(staffingLabel('surgeon_led', { noSeparateWatcher: true })).toBe('Surgeon-led');
    expect(staffingLine('surgeon_led', { noSeparateWatcher: true })).toBe('Surgeon-led · No separate person watching');
    expect(staffingLine('surgeon_led', { noSeparateWatcher: false })).toBe('Surgeon-led, with a watcher');
    for (const m of STAFFING_MODES) {
      expect(staffingLabel(m.key, { noSeparateWatcher: true })).not.toContain('with a watcher');
      expect(staffingLine(m.key)).toBe(m.label);
    }
    expect(staffingLabel('provider', { noSeparateWatcher: true })).toBe('Anesthesia provider present');
    // The choice on the start screen keeps its longer wording.
    expect(STAFFING_MODES.find((m) => m.key === 'surgeon_led')?.label).toBe('Surgeon-led, with a watcher');
    expect(MONITORS.map((m) => m.label)).toEqual([
      'Pulse oximeter', 'Blood pressure cuff', 'ECG', 'Capnography', 'Temperature',
    ]);
    expect(monitorLabel('bp_cuff')).toBe('Blood pressure cuff');
    expect(fluidLabel('urine')).toBe('Urine');
    expect(FLUID_KINDS).toHaveLength(4);
    for (const s of ALL_STEPS) {
      expect(STEP_LABELS[s].length).toBeGreaterThan(0);
      expect(STEP_MARKS[s].length).toBeGreaterThan(0);
    }
  });

  test('no monitor starts ticked', () => {
    const m = emptyMonitors();
    for (const key of Object.keys(m) as (keyof typeof m)[]) expect(m[key]).toEqual({ inUse: false, reason: '' });
  });
});

// The numbers in these tests are arbitrary (7, 11, 13…). They stand for "what someone typed"
// and are not doses to give.
describe('anesthesia totals (sums of what was typed)', () => {
  test('amounts print without float noise', () => {
    expect(formatAmount(0.1 + 0.2)).toBe('0.3');
    expect(formatAmount(150)).toBe('150');
    expect(formatAmount(2.5)).toBe('2.5');
    expect(formatAmount(Number.NaN)).toBe('');
  });

  test('a running total per drug, in the order first given', () => {
    const doses = [
      dose('Ketamine', 7, 'mg', '14:10', { drugKey: 'ketamine' }),
      dose('Midazolam', 3, 'mg', '14:05', { drugKey: 'midazolam' }),
      dose('Ketamine', 11, 'mg', '14:25', { drugKey: 'ketamine' }),
    ];
    const totals = doseTotals(doses);
    expect(totals.map((t) => t.drug)).toEqual(['Midazolam', 'Ketamine']);
    expect(totalText(totals[1])).toBe('18 mg');
    expect(totals[1].amounts[0].count).toBe(2);
    expect(totalForDrug(doses, { drug: 'Ketamine', drugKey: 'ketamine' })).toBe('18 mg');
    expect(totalForDrug(doses, { drug: 'Propofol', drugKey: 'propofol' })).toBe('');
  });

  test('units are never converted: mg and mcg of one drug stay two totals', () => {
    const doses = [
      dose('Fentanyl', 13, 'mcg', '14:00', { drugKey: 'fentanyl' }),
      dose('Fentanyl', 0.5, 'mg', '14:10', { drugKey: 'fentanyl' }),
      dose('Fentanyl', 17, 'mcg', '14:20', { drugKey: 'fentanyl' }),
    ];
    expect(totalText(doseTotals(doses)[0])).toBe('30 mcg + 0.5 mg');
  });

  test('typed names match without regard to case or spaces; struck doses do not count', () => {
    const doses = [
      dose('Cefazolin', 3, 'g', '14:00'),
      dose(' cefazolin ', 4, 'g', '14:30'),
      dose('Cefazolin', 9, 'g', '14:40', { status: 'entered_in_error' }),
    ];
    expect(drugId(doses[1])).toBe('cefazolin');
    expect(totalText(doseTotals(doses)[0])).toBe('7 g');
  });

  test('per kg is the typed dose over the weight, in the unit typed', () => {
    expect(perKgText(100, 'mg', 62)).toBe('1.61 mg per kg');
    expect(perKgText(100, 'mcg', 50)).toBe('2 mcg per kg');
    expect(perKgText(1000, 'mg', 62)).toBe('16.1 mg per kg');
    expect(perKgText(100, 'mg', null)).toBeNull();
    expect(perKgText(null, 'mg', 62)).toBeNull();
    expect(perKgText(0, 'mg', 62)).toBeNull();
    expect(perKgText(10, 'ml', 62)).toBeNull();
    expect(perKgText(2, '%', 62)).toBeNull();
    expect(perKgText(100, 'mg', 0)).toBeNull();
  });

  test('fluid totals per kind', () => {
    const fluids = [
      fluid('fluid_in', 500, '14:00'),
      fluid('fluid_in', 250, '14:30'),
      fluid('blood_loss', 150, '14:40'),
      fluid('urine', 100, '14:45', { status: 'entered_in_error' }),
    ];
    expect(fluidTotals(fluids)).toEqual({ fluid_in: 750, blood_product: 0, blood_loss: 150, urine: 0 });
  });
});

describe('anesthesia dose, fluid and note forms', () => {
  test('picking a drug sets its usual unit and route and leaves the dose empty', () => {
    const draft = doseDraftFor(drugByKey('fentanyl')!);
    expect(draft).toMatchObject({ drugKey: 'fentanyl', drug: 'Fentanyl', unit: 'mcg', route: 'IV', dose: '', strength: '' });
    for (const d of DRUG_LIST) expect(doseDraftFor(d).dose).toBe('');
    expect(emptyDoseDraft().dose).toBe('');
  });

  test('a dose needs a drug, a number above 0, a unit and a route', () => {
    expect(readDose(emptyDoseDraft())).toEqual({ ok: false, error: 'Choose or type the drug.' });
    const k = doseDraftFor(drugByKey('ketamine')!);
    expect(readDose(k)).toEqual({ ok: false, error: 'Enter the dose.' });
    expect(readDose({ ...k, dose: '0' })).toEqual({ ok: false, error: 'Enter a dose above 0.' });
    expect(readDose({ ...k, dose: '7', unit: '' })).toEqual({ ok: false, error: 'Choose the unit.' });
    expect(readDose({ ...k, dose: '7', route: '' })).toEqual({ ok: false, error: 'Choose the route.' });
    expect(readDose({ ...k, dose: '7', strength: ' as on the vial ' })).toEqual({
      ok: true,
      value: { drug: 'Ketamine', drugKey: 'ketamine', strength: 'as on the vial', dose: 7, unit: 'mg', route: 'IV' },
    });
  });

  test('free text works for a drug that is not on the list', () => {
    const typed = { ...doseDraftTyped('Drug not on the list'), dose: '3', unit: 'g', route: 'IV' };
    expect(readDose(typed)).toMatchObject({ ok: true, value: { drug: 'Drug not on the list', drugKey: null, strength: null } });
    expect(doseDraftTyped('X', doseDraftFor(drugByKey('ketamine')!))).toMatchObject({ drugKey: null, drug: 'X', unit: 'mg' });
  });

  test('the antibiotic keeps its key (for the reminder) and the name typed', () => {
    const a = { ...doseDraftFor(drugByKey('antibiotic')!), which: 'cefazolin', dose: '3' };
    expect(readDose(a)).toMatchObject({ ok: true, value: { drug: 'Antibiotic: cefazolin', drugKey: 'antibiotic', unit: 'g' } });
    expect(readDose({ ...a, which: '' })).toMatchObject({ ok: true, value: { drug: 'Antibiotic' } });
  });

  test('fluids and notes', () => {
    expect(readFluid(null, '500', '')).toMatchObject({ ok: false });
    expect(readFluid('fluid_in', '', '')).toMatchObject({ ok: false });
    expect(readFluid('fluid_in', '0', '')).toMatchObject({ ok: false });
    expect(readFluid('fluid_in', '500', ' Ringer ')).toEqual({ ok: true, value: { kind: 'fluid_in', volumeMl: 500, label: 'Ringer' } });
    expect(readFluid('urine', '120', '')).toEqual({ ok: true, value: { kind: 'urine', volumeMl: 120, label: null } });
    expect(readNote('  ')).toMatchObject({ ok: false });
    expect(readNote(' Patient moved ')).toEqual({ ok: true, value: 'Patient moved' });
  });
});

describe('anesthesia rounds', () => {
  test('the round asks pulse, pressure, SpO2, then what the monitors add', () => {
    const keys = (m: ReturnType<typeof monitors>) => roundFields(m).map((f) => f.key);
    expect(keys(monitors('pulse_oximeter', 'bp_cuff'))).toEqual(['pulse', 'systolic', 'diastolic', 'spo2']);
    expect(keys(monitors('pulse_oximeter', 'bp_cuff', 'capnography', 'temperature'))).toEqual([
      'pulse', 'systolic', 'diastolic', 'spo2', 'etco2', 'respiration', 'temperature',
    ]);
    // A monitor that isn't here takes its field away; pulse is always asked.
    expect(keys(monitors())).toEqual(['pulse']);
    expect(keys(monitors('ecg'))).toEqual(['pulse']);
    expect(ALL_ROUND_FIELDS).toHaveLength(7);
  });

  test('only a surgeon-led case asks "Responds to voice?"', () => {
    expect(asksRespondsToVoice('surgeon_led')).toBe(true);
    expect(asksRespondsToVoice('provider')).toBe(false);
    expect(asksRespondsToVoice('local_only')).toBe(false);
  });

  test('the number pad', () => {
    expect(pressPad('', '7', false)).toBe('7');
    expect(pressPad('7', '6', false)).toBe('76');
    expect(pressPad('76', 'back', false)).toBe('7');
    expect(pressPad('', 'back', false)).toBe('');
    expect(pressPad('0', '5', false)).toBe('5');
    expect(pressPad('36', '.', true)).toBe('36.');
    expect(pressPad('36.', '.', true)).toBe('36.');
    expect(pressPad('', '.', true)).toBe('0.');
    expect(pressPad('36', '.', false)).toBe('36');
    expect(pressPad('123456', '7', false)).toBe('123456');
    expect(pressPad('12', '3', false, 2)).toBe('12');
    expect(padNumber('36.5')).toBe(36.5);
    expect(padNumber('36.')).toBe(36);
    expect(padNumber('')).toBeNull();
    expect(padNumber('.')).toBeNull();
    expect(padNumber('abc')).toBeNull();
  });

  test('the last reading is only ever a hint; a new round starts empty', () => {
    const last = reading('14:05', { pulse: 76, systolic: 118, diastolic: 72, spo2: 98, temperature: 36.5 });
    expect(roundHints(last)).toEqual({
      pulse: 'last 76', systolic: 'last 118', diastolic: 'last 72', spo2: 'last 98', temperature: 'last 36.5',
    });
    expect(roundHints(null)).toEqual({});
    const draft = emptyRoundDraft();
    expect(Object.values(draft).every((v) => v === '' || v === null)).toBe(true);
  });

  test('a value outside the usual range gets a note and still saves', () => {
    const fields = roundFields(monitors('pulse_oximeter', 'bp_cuff', 'capnography', 'temperature'));
    const draft = { ...emptyRoundDraft(), pulse: '300', systolic: '300', diastolic: '10', spo2: '40', respiration: '2', temperature: '50', etco2: '90' };
    const warnings = roundWarnings(draft, fields);
    expect(warnings).toEqual([
      'Check this value: Pulse 300 /min is outside the usual range (20–250).',
      'Check this value: Systolic 300 mmHg is outside the usual range (50–260).',
      'Check this value: Diastolic 10 mmHg is outside the usual range (20–160).',
      'Check this value: SpO2 40 % is outside the usual range (50–100).',
      'Check this value: Respiration 2 /min is outside the usual range (4–80).',
      'Check this value: Temperature 50 °C is outside the usual range (30–45).',
    ]);
    const saved = readRound(draft, fields, false);
    expect(saved).toMatchObject({ ok: true, values: { pulse: 300, systolic: 300, diastolic: 10, spo2: 40, etco2: 90 } });
  });

  test('usual values get no note; systolic at or below diastolic does', () => {
    const fields = roundFields(monitors('pulse_oximeter', 'bp_cuff'));
    expect(roundWarnings({ ...emptyRoundDraft(), pulse: '76', systolic: '118', diastolic: '72', spo2: '98' }, fields)).toEqual([]);
    expect(roundWarnings({ ...emptyRoundDraft(), systolic: '70', diastolic: '90' }, fields)).toEqual([
      'Check this value: systolic is usually higher than diastolic.',
    ]);
    expect(roundWarnings(emptyRoundDraft(), fields)).toEqual([]);
    // Without a cuff the pressure fields aren't asked, so they can't warn.
    expect(roundWarnings({ ...emptyRoundDraft(), systolic: '70', diastolic: '90' }, roundFields(monitors()))).toEqual([]);
  });

  test('a round saves only the fields it asks for; partial is fine, empty is not', () => {
    const fields = roundFields(monitors('pulse_oximeter'));
    expect(readRound(emptyRoundDraft(), fields, false)).toEqual({ ok: false, error: 'Enter at least one reading.' });
    const partial = readRound({ ...emptyRoundDraft(), pulse: '80', systolic: '120' }, fields, false);
    expect(partial).toMatchObject({ ok: true, values: { pulse: 80, systolic: null, spo2: null, respondsToVoice: null } });
    expect(readRound({ ...emptyRoundDraft(), temperature: '.' }, roundFields(monitors('temperature')), false)).toEqual({
      ok: false, error: 'Temperature: enter a number.',
    });
  });

  test('"Responds to voice?" is saved only where it is asked', () => {
    const fields = roundFields(monitors());
    const yes = { ...emptyRoundDraft(), respondsToVoice: 'yes' as const };
    expect(readRound(yes, fields, true)).toMatchObject({ ok: true, values: { respondsToVoice: 'yes', pulse: null } });
    expect(readRound(yes, fields, false)).toMatchObject({ ok: false });
  });

  test('the last readings line', () => {
    expect(lastReadingLine(null)).toBe('No round yet');
    expect(lastReadingLine(reading('14:05'))).toBe('118/72 · pulse 76 · SpO2 98');
    expect(lastReadingLine(reading('14:05', { systolic: null, etco2: 35, respiration: 14, temperature: 36.5, respondsToVoice: 'yes' }))).toBe(
      '?/72 · pulse 76 · SpO2 98 · EtCO2 35 · resp 14 · temp 36.5 · responds to voice: yes',
    );
    expect(lastReadingLine(reading('14:05', { pulse: null, systolic: null, diastolic: null, spo2: null }))).toBe('No values');
  });
});
