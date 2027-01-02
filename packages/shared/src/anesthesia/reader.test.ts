// packages/shared/src/anesthesia/reader.test.ts
// The record's wording for a reader of another language (reader.ts): every word of the lists
// is marked, the record's own English never moves with the language of the screen, and a
// reader's line keeps every dose, unit, route and time as written.
import { afterEach, describe, expect, test } from 'bun:test';
import { createI18n, setActiveI18n, stripIsolates } from '../i18n';
import {
  DRUG_LIST,
  FLUID_KINDS,
  MONITORS,
  MONITOR_REASONS,
  NO_SEPARATE_WATCHER,
  STAFFING_MODES,
  STEP_LABELS,
  SURGEON_LED_ALONE_LABEL,
  TECHNIQUES,
  TEMPLATES,
  staffingLine,
} from './catalog';
import { CHECKLIST_PAUSES, DONE } from './checklist';
import { formatDay } from './clock';
import { missingList } from './missing';
import { RECORD_ENGLISH, i18nFor, isRecordWord } from './reader';
import { doseLine, eventLine, fluidLine, readingLine, recordLines } from './summary';
import { anesCase, checklist, dose, event, fluid, iso, monitors, reading, record } from './testing/fixtures';
import { AIRWAY_ITEMS, ASA_CLASS_OPTIONS, ASA_EMERGENCY_LABEL, HISTORY_ITEMS, NOT_READY_LABEL, READY_LABEL, planParts, planShown, planText } from './webAssessment';
import { CLEARANCE_MARK_TEXT, SURGERY_CLEARANCE_OPTIONS } from './webClearance';
import { CASE_STATUS_LABELS, PROVIDER_TYPE_LABELS, STAFF_ROLE_LABELS } from './webRecord';

afterEach(() => {
  setActiveI18n(null);
});

describe('every word of the lists is marked', () => {
  const drugNames = new Set(DRUG_LIST.map((d) => d.name));
  const lists: Array<[string, readonly string[]]> = [
    ['case status', Object.values(CASE_STATUS_LABELS)],
    ['staff roles', Object.values(STAFF_ROLE_LABELS)],
    ['kinds of provider', Object.values(PROVIDER_TYPE_LABELS)],
    ['staffing', [...STAFFING_MODES.map((m) => m.label), SURGEON_LED_ALONE_LABEL, NO_SEPARATE_WATCHER]],
    ['monitors', MONITORS.map((m) => m.label)],
    ['reasons for a monitor not in use', [...MONITOR_REASONS]],
    ['techniques', [...TECHNIQUES]],
    ['steps', Object.values(STEP_LABELS)],
    // A template named after a drug keeps the drug's name.
    ['built-in templates', TEMPLATES.map((t) => t.name).filter((n) => !drugNames.has(n))],
    ['fluids', FLUID_KINDS.flatMap((k) => [k.label, k.total])],
    ['checklist pauses', CHECKLIST_PAUSES.flatMap((p) => [p.title, p.when, ...p.items.flatMap((i) => [i.text, ...(i.answers ?? [])])])],
    ['ASA classes', [...ASA_CLASS_OPTIONS.map((o) => o.label), ASA_EMERGENCY_LABEL]],
    ['airway', AIRWAY_ITEMS.flatMap((i) => [i.label, ...i.options.map((o) => o.label)])],
    ['history', HISTORY_ITEMS.map((i) => i.label)],
    ['ready', [READY_LABEL, NOT_READY_LABEL, 'Done']],
    ['clearance marks', Object.values(CLEARANCE_MARK_TEXT).flatMap((m) => [m.yes, m.no])],
    ['clearance rules', SURGERY_CLEARANCE_OPTIONS.map((o) => o.label)],
  ];
  for (const [name, words] of lists) {
    test(name, () => {
      expect(words.length).toBeGreaterThan(0);
      expect(words.filter((w) => !isRecordWord(w))).toEqual([]);
    });
  }

  test('a drug, a route and the stored tick are not words', () => {
    expect(isRecordWord('Ketamine')).toBe(false);
    expect(isRecordWord('IV')).toBe(false);
    expect(isRecordWord(DONE)).toBe(false);
  });
});

const SAMPLE = record({
  events: [event('anesthesia_start', '14:00'), event('note', '14:20', { detail: 'Cast applied' }), event('handover', '14:40', { detail: 'To the recovery nurse' })],
  doses: [dose('Ketamine', 163, 'mg', '14:02', { route: 'IV', calledOutBy: 'Dr. Omar Khalil', readBack: true })],
  fluids: [fluid('fluid_in', 500, '14:03', { label: "Ringer's lactate" })],
  readings: [reading('14:05', { pulse: 84, systolic: 128, diastolic: 82, spo2: 98, respondsToVoice: 'yes' })],
  checklists: [checklist('checklist_1', '14:01')],
});

/** Made-up words, so a test never looks like a real translation. */
const CATALOG = {
  'Anesthesia start\u241fanesthesia': 'W-start',
  'Handover\u241fanesthesia': 'W-handover',
  'Fluid in\u241fanesthesia': 'W-fluid',
  'Checklist pause 1\u241fanesthesia': 'W-pause',
  'Surgeon-led\u241fanesthesia': 'W-led',
  'No separate person watching\u241fanesthesia': 'W-nobody',
  'Note: {text}': 'W-note: {text}',
  'pulse {value}': 'W-pulse {value}',
  'BP {value}': 'W-bp {value}',
  'responds to voice: yes': 'W-voice-yes',
  'Round: {readings}': 'W-round: {readings}',
  'called out by {name}': 'W-called {name}',
  'read back': 'W-read',
  '{ticked} of {all} ticked': 'W-ticked {ticked}/{all}',
  'No anesthesia end': 'W-no-end',
  'Dec\u241fmonth': 'W-dec',
  'Spinal\u241fanesthesia': 'W-spinal',
  '{count, plural, one {Pulse not charted in {missing} of # round} other {Pulse not charted in {missing} of # rounds}}':
    '{count, plural, one {W-one {missing}/#} other {W-other {missing}/#}}',
};

describe("the record's own English", () => {
  test('is what every builder gives when no reader is named', () => {
    const lines = recordLines(SAMPLE);
    expect(lines.map((l) => l.text)).toEqual([
      'Anesthesia start',
      'Checklist pause 1: 0 of 7 ticked',
      'Ketamine 163 mg IV · called out by Dr. Omar Khalil · read back',
      "Fluid in 500 ml (Ringer's lactate)",
      'Round: pulse 84 · BP 128/82 · SpO2 98 · responds to voice: yes',
      'Note: Cast applied',
      'Handover: To the recovery nurse',
    ]);
    expect(recordLines(SAMPLE, RECORD_ENGLISH)).toEqual(lines);
  });

  test('does not move with the language of the screen', () => {
    const english = recordLines(SAMPLE);
    const missing = missingList({ anesCase: anesCase(), template: { steps: [], reminders: [] }, record: SAMPLE, drugs: [], weightKg: null, nowMs: Date.parse(iso('15:00')) });
    for (const lang of ['ar', 'de'] as const) {
      setActiveI18n(createI18n(lang, CATALOG));
      expect(recordLines(SAMPLE)).toEqual(english);
      expect(missingList({ anesCase: anesCase(), template: { steps: [], reminders: [] }, record: SAMPLE, drugs: [], weightKg: null, nowMs: Date.parse(iso('15:00')) })).toEqual(missing);
      expect(staffingLine('surgeon_led', { noSeparateWatcher: true })).toBe('Surgeon-led · No separate person watching');
      // what the phone compares a line with
      expect(recordLines(SAMPLE).some((l) => l.text.startsWith('Note: '))).toBe(true);
    }
  });
});

describe('a reader of another language', () => {
  const de = createI18n('de', CATALOG);
  const ar = createI18n('ar', CATALOG);

  test('gets the words of the lists and the sentences in that language', () => {
    expect(eventLine(event('anesthesia_start', '14:00'), de)).toBe('W-start');
    expect(eventLine(event('note', '14:20', { detail: 'Cast applied' }), de)).toBe('W-note: Cast applied');
    expect(eventLine(event('handover', '14:40', { detail: 'To the recovery nurse' }), de)).toBe('W-handover: To the recovery nurse');
    expect(readingLine(reading('14:05', { pulse: 84, systolic: 128, diastolic: 82, spo2: 98, respondsToVoice: 'yes' }), de)).toBe(
      'W-round: W-pulse 84 · W-bp 128/82 · SpO2 98 · W-voice-yes',
    );
    expect(staffingLine('surgeon_led', { noSeparateWatcher: true }, de)).toBe('W-led · W-nobody');
    expect(recordLines(SAMPLE, de).find((l) => l.table === 'checklists')?.text).toBe('W-pause: W-ticked 0/7');
  });

  test('a word that has no translation yet, typed text and data stay as they are', () => {
    expect(eventLine(event('induction', '14:00'), de)).toBe('Induction');
    const writer = i18nFor(de);
    expect(writer.word('Ketamine')).toBe('Ketamine');
    expect(writer.word('Suction machine not here')).toBe('Suction machine not here');
    expect(writer.translated).toBe(true);
    expect(i18nFor().translated).toBe(false);
  });

  test('a dose is never translated or reordered', () => {
    const d = dose('Ketamine', 163, 'mg', '14:02', { route: 'IV', calledOutBy: 'Dr. Omar Khalil', readBack: true });
    expect(doseLine(d, de)).toBe('Ketamine 163 mg IV · W-called Dr. Omar Khalil · W-read');
    const arabic = doseLine(d, ar);
    expect(stripIsolates(arabic)).toBe('Ketamine 163 mg IV · W-called Dr. Omar Khalil · W-read');
    // held left to right as one run, so the amount cannot leave its unit
    expect(arabic.startsWith('\u2066Ketamine 163 mg IV\u2069')).toBe(true);
    const f = fluidLine(fluid('fluid_in', 500, '14:03', { label: "Ringer's lactate" }), ar);
    expect(f).toBe("W-fluid \u2066500 ml\u2069 (\u2066Ringer's lactate\u2069)");
  });

  test('counts take the plural of the language, the numbers stay', () => {
    const input = {
      anesCase: anesCase({ monitors: monitors() }),
      template: { steps: [], reminders: [] },
      record: record({ events: [event('anesthesia_start', '14:00')], readings: [reading('14:05', { pulse: null }), reading('14:10', { pulse: null }), reading('14:15', { pulse: 80 })] }),
      drugs: [],
      weightKg: 70,
      nowMs: Date.parse(iso('14:16')),
    };
    const english = missingList(input).map((m) => m.text);
    expect(english).toContain('Pulse not charted in 2 of 3 rounds');
    expect(english).toContain('No anesthesia end');
    const german = missingList(input, de).map((m) => m.text);
    expect(german).toContain('W-other 2/3');
    expect(german).toContain('W-no-end');
    expect(missingList(input, de).map((m) => m.key)).toEqual(missingList(input).map((m) => m.key));
  });

  test('the stored plan keeps its English technique; only the drawn word changes', () => {
    const stored = planText('Spinal', 'Bupivacaine 0.5% 3 mL');
    expect(stored).toBe('Spinal: Bupivacaine 0.5% 3 mL');
    expect(planShown(stored)).toBe('Spinal: Bupivacaine 0.5% 3 mL');
    expect(planShown(stored, de)).toBe('W-spinal: Bupivacaine 0.5% 3 mL');
    expect(planShown(stored, ar)).toBe('W-spinal: \u2066Bupivacaine 0.5% 3 mL\u2069');
    expect(planShown('Spinal', de)).toBe('W-spinal');
    // typed text that only looks like a technique is data
    expect(planShown('Spinal block with sedation', de)).toBe('Spinal block with sedation');
    expect(planShown(null, de)).toBe('');
    // and the form still reads the stored text back
    expect(planParts(stored)).toEqual({ technique: 'Spinal', planNote: 'Bupivacaine 0.5% 3 mL' });
  });

  test('a date takes the month of the language, the same shape', () => {
    const day = '2026-12-20T02:00:00.000Z';
    expect(formatDay(day)).toMatch(/^\d{1,2} Dec 2026$/);
    expect(formatDay(day, de)).toBe(formatDay(day).replace('Dec', 'W-dec'));
  });
});
