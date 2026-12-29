// packages/shared/src/anesthesia/listFields.test.ts
// A template holds no dose, and a drug on the pick list holds no dose and no limit: the two
// body readers take the fields they know and refuse a body with any other key. This holds for
// whoever saves the list, an admin or a lead (plan D22).
import { describe, expect, test } from 'bun:test';
import { DRUG_INPUT_FIELDS, TEMPLATE_INPUT_FIELDS, validateDrugInput, validateTemplateInput } from './api';

const template = {
  key: 'spinal',
  name: 'Spinal',
  technique: 'Spinal',
  steps: ['anesthesia_start', 'spinal'],
  drugButtons: ['bupivacaine_heavy'],
  reminders: ['round_overdue'],
};
const drug = { key: 'morphine', name: 'Morphine', strengths: ['10 mg/ml'], unit: 'mg', route: 'IV', controlled: true };
const errorsOf = (r: { ok: boolean; errors?: string[] }) => (r.ok ? [] : (r.errors ?? []));

describe('a template', () => {
  test('is a name, a technique, steps, drug buttons and reminders', () => {
    expect([...TEMPLATE_INPUT_FIELDS].sort()).toEqual(
      ['active', 'basedOnUpdatedAt', 'drugButtons', 'id', 'key', 'name', 'position', 'reminders', 'steps', 'technique'].sort(),
    );
    const r = validateTemplateInput(template);
    expect(errorsOf(r)).toEqual([]);
  });

  test('no field of it can carry an amount', () => {
    for (const field of TEMPLATE_INPUT_FIELDS) {
      expect(field).not.toMatch(/dose|amount|rate|limit|max|mg|volume|total|quantity/i);
    }
  });

  for (const extra of ['dose', 'defaultDose', 'doses', 'rate', 'proposedRate', 'limit', 'maxDose', 'amount', 'defaultAmount', 'presets', 'notes']) {
    test(`a body with "${extra}" is refused`, () => {
      const r = validateTemplateInput({ ...template, [extra]: 5 });
      expect(r.ok).toBe(false);
      expect(errorsOf(r)).toContain(`${extra} is not a field of a template.`);
    });
  }

  test('a column name is no way round it', () => {
    const r = validateTemplateInput({ ...template, default_dose: '5 mg' });
    expect(r.ok).toBe(false);
    expect(errorsOf(r)).toContain('defaultDose is not a field of a template.');
  });

  test('a drug button is the key of a drug as text, never an object with a dose', () => {
    expect(validateTemplateInput({ ...template, drugButtons: [{ key: 'bupivacaine_heavy', dose: 12 }] }).ok).toBe(false);
    expect(validateTemplateInput({ ...template, drugButtons: [['bupivacaine_heavy', 12]] }).ok).toBe(false);
  });

  test('a row read from the server can be sent back: what the server set itself is read past', () => {
    const stored = { ...template, id: undefined, updatedAt: '2026-03-03T10:00:00.000Z', updatedById: null, updatedByName: 'Admin Made-up' };
    const r = validateTemplateInput(stored);
    expect(errorsOf(r)).toEqual([]);
    expect(r.ok && Object.keys(r.value)).not.toContain('updatedByName');
  });

  test('takes the time the row was read at, and nothing else that is not a field', () => {
    const r = validateTemplateInput({ ...template, basedOnUpdatedAt: '2026-03-03T10:00:00.000Z' });
    expect(r.ok && r.value.basedOnUpdatedAt).toBe('2026-03-03T10:00:00.000Z');
    expect(validateTemplateInput({ ...template, basedOnUpdatedAt: 'yesterday' }).ok).toBe(false);
    const plain = validateTemplateInput(template);
    expect(plain.ok && 'basedOnUpdatedAt' in plain.value).toBe(false);
  });
});

describe('a drug on the pick list', () => {
  test('is a name, strengths, a unit, a route and marks', () => {
    expect([...DRUG_INPUT_FIELDS].sort()).toEqual(
      ['active', 'antibiotic', 'basedOnUpdatedAt', 'controlled', 'drugClass', 'id', 'key', 'name', 'position', 'route', 'strengths', 'unit'].sort(),
    );
    expect(errorsOf(validateDrugInput(drug))).toEqual([]);
  });

  for (const extra of ['dose', 'defaultDose', 'maxDose', 'limit', 'rate', 'amount', 'perKg']) {
    test(`a body with "${extra}" is refused`, () => {
      const r = validateDrugInput({ ...drug, [extra]: 5 });
      expect(r.ok).toBe(false);
      expect(errorsOf(r)).toContain(`${extra} is not a field of a drug on the list.`);
    });
  }

  test('takes the time the row was read at', () => {
    const r = validateDrugInput({ ...drug, based_on_updated_at: '2026-03-03T10:00:00.000Z' });
    expect(r.ok && r.value.basedOnUpdatedAt).toBe('2026-03-03T10:00:00.000Z');
  });
});
