// Typed numbers on the phone that were stored as a different number, or dropped: the vitals
// and height/weight typing filters (2,500 kept as 2.5, 2.5.1 as 2.51), the controlled drug
// amounts, and digit-only fields that dropped Arabic-Indic digits. A decimal comma and
// Arabic-Indic digits are read; a number that could be read two ways is refused with one plain
// sentence, and nothing is saved.
import * as fs from 'fs';
import * as path from 'path';
import { activeTable, emptyOwnRow } from '@firstline/shared/anesthesia';
import { cleanDecimalTyping, emptyVitalsDraft, itemsFromDraft, parseDecimal, readVitalField } from '../../components/patient-chart/visits/visitsLogic';
import { cleanMeasureTyping } from '../../components/units/MeasureEntryField';
import { formatDateTyping } from '../../components/patient-chart/clinical-lists/clinicalListsLogic';
import { emptyControlledDraft, readControlledDraft } from '../anesthesia/controlledDrugs';
import { doseNotCheckedLine } from '../anesthesia/limitGaps';
import { limitChoiceLine } from '../anesthesia/limitChoice';
import { typedMeasuresPatch } from '../typedMeasures';

const HELP = 'type a plain number, such as 2.5 or 2500, without thousands separators.';
const newId = () => 'id-1';

describe('vitals typing filter and reader', () => {
  test('the filter keeps what was typed instead of turning it into another number', () => {
    expect(cleanDecimalTyping('2,500')).toBe('2,500');
    expect(cleanDecimalTyping('2.5.1')).toBe('2.5.1');
    expect(cleanMeasureTyping('2,500')).toBe('2,500');
    expect(cleanMeasureTyping('2.5.1')).toBe('2.5.1');
  });

  test('Arabic-Indic digits are kept, shown as 0-9', () => {
    expect(cleanDecimalTyping('٣٦٫٨')).toBe('36.8');
    expect(cleanMeasureTyping('٧٢')).toBe('72');
  });

  test('2,500 and 2.5.1 are refused with the sentence, nothing saved', () => {
    expect(parseDecimal('2,500')).toBe('invalid');
    expect(readVitalField('weight', { unit: 'kg', value: '2,500' })).toEqual({ ok: false, error: `Weight: ${HELP}` });
    expect(readVitalField('temperature', { unit: 'Cel', value: '36.5.1' })).toEqual({ ok: false, error: `Temperature: ${HELP}` });
    const d = emptyVitalsDraft();
    d.systolic = '1.200';
    d.diastolic = '80';
    expect(itemsFromDraft(d, '2026-12-12T09:00:00.000Z', newId)).toEqual({ ok: false, error: `Blood pressure: ${HELP}` });
  });

  test('English and a decimal comma read as before', () => {
    expect(parseDecimal('36,8')).toBe(36.8);
    expect(parseDecimal('36.5')).toBe(36.5);
    expect(parseDecimal('2')).toBe(2);
    expect(cleanDecimalTyping('36.5')).toBe('36.5');
    expect(readVitalField('heart_rate', { unit: '/min', value: 'x' })).toEqual({ ok: false, error: 'Pulse: enter a number.' });
  });
});

describe('Patient Info height and weight on the phone', () => {
  test('2,500 is refused with one sentence', () => {
    const stored = { heightValue: null, heightUnit: null, weightValue: null, weightUnit: null };
    const r = typedMeasuresPatch(stored, { height: { unit: 'cm', value: '' }, weight: { unit: 'kg', value: '2,500' } });
    expect(r).toEqual({ ok: false, error: `Weight: ${HELP}` });
  });
});

describe('controlled drug amounts', () => {
  const draft = { ...emptyControlledDraft(), drug: 'Ketamine', unit: 'mg' };

  test('2,500 drawn up is refused, not stored as 2.5', () => {
    expect(readControlledDraft({ ...draft, drawnUp: '2,500' })).toEqual({ ok: false, errors: [`Drawn up: ${HELP}`] });
  });

  test('Arabic-Indic digits and a decimal comma are read', () => {
    const r = readControlledDraft({ ...draft, drawnUp: '٢٠٠', wasted: '2,5' });
    expect(r.ok && r.value.drawnUp).toBe(200);
    expect(r.ok && r.value.wasted).toBe(2.5);
  });
});

describe('own limit table rows that can no longer be read', () => {
  const settings = {
    tableId: 'own' as const,
    ownRows: [
      { ...emptyOwnRow(), name: 'Lidocaine', maxMg: '2,500' },
      { ...emptyOwnRow(), name: 'Mepivacaine', maxMg: '1.000' },
    ],
  };

  test('the dose form says the dose is not checked', () => {
    const table = activeTable(settings);
    expect(doseNotCheckedLine(table, { drug: 'Lidocaine', drugKey: 'lidocaine' })).toContain('not checked');
    expect(doseNotCheckedLine(table, { drug: 'Mepivacaine', drugKey: null })).toContain('not checked');
  });

  test('the cases list does not call the check simply on', () => {
    expect(limitChoiceLine(activeTable(settings))).toContain("can't be read");
  });
});

describe('digit-only fields', () => {
  test('a date typed in Arabic-Indic digits is kept', () => {
    expect(formatDateTyping('٢٠٢٦١٢٢٣')).toBe('2026-12-23');
  });

  test('no digit-only field drops Arabic-Indic digits', () => {
    const root = path.join(__dirname, '..', '..');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) {
          if (name !== '__tests__' && name !== 'node_modules') walk(full);
        } else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) {
          const text = fs.readFileSync(full, 'utf8');
          // Dropping everything but 0-9 also drops ٠-٩ and ۰-۹; digitsOnly() keeps them.
          if (/\.replace\(\/(\\D|\[\^0-9\]|\[\^\\d\])\/g/.test(text)) hits.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(hits).toEqual([]);
  });
});
