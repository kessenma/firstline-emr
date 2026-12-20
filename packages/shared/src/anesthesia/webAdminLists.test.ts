// packages/shared/src/anesthesia/webAdminLists.test.ts
// The organization's drug list and templates as an admin edits them.
import { describe, expect, test } from 'bun:test';
import { validateDrugInput, validateTemplateInput, type CaseTemplateRow, type DrugListRow } from './api';
import { DRUG_LIST, TEMPLATES } from './catalog';
import {
  BUILT_IN_IN_USE,
  NO_ANTIBIOTIC_ON_LIST,
  REMINDER_OPTIONS,
  antibioticReminderCannotClear,
  STEP_OPTIONS,
  builtInDrugInputs,
  builtInTemplateInputs,
  drugChoices,
  drugDraftFrom,
  emptyDrugDraft,
  emptyTemplateDraft,
  listKeyFromName,
  moved,
  DRUG_NAME_TAKEN,
  TEMPLATE_NAME_TAKEN,
  readDrugDraft,
  readTemplateDraft,
  splitStrengths,
  stepsLine,
  templateDraftFrom,
  toggled,
} from './webAdminLists';

const drugRow = (over: Partial<DrugListRow> = {}): DrugListRow => ({
  id: 'id-1',
  key: 'ketamine',
  name: 'Ketamine',
  strengths: ['50 mg/ml'],
  unit: 'mg',
  route: 'IV',
  drugClass: null,
  controlled: true,
  antibiotic: false,
  active: true,
  position: 0,
  updatedById: null,
  updatedByName: null,
  createdAt: '2026-03-03T10:00:00.000Z',
  updatedAt: '2026-03-03T10:00:00.000Z',
  ...over,
});

describe('keys', () => {
  test('are made from the name and never clash', () => {
    expect(listKeyFromName('Bupivacaine 0.5% (heavy)', [])).toBe('bupivacaine_0_5_heavy');
    expect(listKeyFromName('Ketamine', ['ketamine'])).toBe('ketamine_2');
    expect(listKeyFromName('Ketamine', ['ketamine', 'ketamine_2'])).toBe('ketamine_3');
    expect(listKeyFromName('  ', [])).toBe('item');
    expect(listKeyFromName('x'.repeat(200), []).length).toBeLessThanOrEqual(64);
  });
});

describe('drugs', () => {
  test('strengths are kept as typed, split on commas and lines', () => {
    expect(splitStrengths('0.5%, 50 mg/ml\n 1:200 000 ')).toEqual(['0.5%', '50 mg/ml', '1:200 000']);
    expect(splitStrengths(' , ')).toEqual([]);
  });

  test('a drug has no dose, range or limit field', () => {
    const fields = Object.keys(emptyDrugDraft(0)).join(' ');
    expect(fields).not.toMatch(/dose|limit|max|min|range|perkg/i);
    const read = readDrugDraft({ ...emptyDrugDraft(0), name: 'Ketamine' }, []);
    expect(read.ok).toBe(true);
    if (read.ok) expect(Object.keys(read.value).join(' ')).not.toMatch(/dose|limit|max|min|range|perkg/i);
  });

  test('a new drug gets a key; an edited one keeps its key', () => {
    const added = readDrugDraft({ ...emptyDrugDraft(3), name: ' Ketamine ', strengths: '50 mg/ml' }, ['ketamine']);
    expect(added).toEqual({
      ok: true,
      value: { id: null, key: 'ketamine_2', name: 'Ketamine', strengths: ['50 mg/ml'], unit: 'mg', route: 'IV', drugClass: null, controlled: false, antibiotic: false, active: true, position: 3 },
    });
    const edited = readDrugDraft({ ...drugDraftFrom(drugRow()), name: 'Ketamine (S)' }, ['ketamine']);
    expect(edited.ok && edited.value.key).toBe('ketamine');
  });

  test('switching off keeps every other field', () => {
    const row = drugRow();
    const read = readDrugDraft({ ...drugDraftFrom(row), active: false }, [row.key]);
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.value.active).toBe(false);
      expect(read.value).toMatchObject({ key: row.key, name: row.name, strengths: row.strengths, controlled: true });
    }
  });

  test('a name is needed', () => {
    expect(readDrugDraft(emptyDrugDraft(0), [])).toEqual({ ok: false, errors: ['Type the name of the drug.'] });
  });

  test('a name another row already has is refused; the row itself may keep or change its name', () => {
    const listed = [{ key: 'ketamine', name: 'Ketamine' }, { key: 'madeupcaine', name: 'Madeupcaine' }];
    const again = readDrugDraft({ ...emptyDrugDraft(2), name: '  ketamine ' }, ['ketamine', 'madeupcaine'], listed);
    expect(again).toEqual({ ok: false, errors: [DRUG_NAME_TAKEN] });
    const own = readDrugDraft({ ...drugDraftFrom(drugRow()), strengths: '10 mg/ml' }, ['ketamine', 'madeupcaine'], listed);
    expect(own.ok).toBe(true);
    const renamedOntoAnother = readDrugDraft({ ...drugDraftFrom(drugRow()), name: 'Madeupcaine' }, ['ketamine', 'madeupcaine'], listed);
    expect(renamedOntoAnother).toEqual({ ok: false, errors: [DRUG_NAME_TAKEN] });
    const template = readTemplateDraft({ ...emptyTemplateDraft(1), name: 'SPINAL', steps: ['incision'] }, ['spinal'], [{ key: 'spinal', name: 'Spinal' }]);
    expect(template).toEqual({ ok: false, errors: [TEMPLATE_NAME_TAKEN] });
  });

  test('the built-in list can be saved as the starting point, and the server takes every row', () => {
    const rows = builtInDrugInputs();
    expect(rows.map((r) => r.key)).toEqual(DRUG_LIST.map((d) => d.key));
    for (const r of rows) expect(validateDrugInput(r).ok).toBe(true);
  });

  test('what is saved passes the server check', () => {
    const read = readDrugDraft({ ...emptyDrugDraft(0), name: 'Tranexamic acid', strengths: '100 mg/ml' }, []);
    expect(read.ok && validateDrugInput(read.value).ok).toBe(true);
  });
});

describe('a list with no antibiotic on it', () => {
  const template = (reminders: string[], active = true) => ({ reminders, active }) as Pick<CaseTemplateRow, 'reminders' | 'active'>;
  const antibiotic = drugRow({ id: 'id-9', key: 'samplecillin', name: 'Samplecillin', controlled: false, antibiotic: true });

  test('the sentence is the agreed one', () => {
    expect(NO_ANTIBIOTIC_ON_LIST).toBe(
      'No drug on your list is marked as an antibiotic, so the antibiotic reminder cannot clear.',
    );
  });

  test('nothing saved: the built-in list is in use and has an antibiotic', () => {
    expect(DRUG_LIST.some((d) => d.antibiotic)).toBe(true);
    expect(antibioticReminderCannotClear([], [])).toBe(false);
  });

  test('an own list without a marked drug, under the built-in templates: the reminder cannot clear', () => {
    expect(TEMPLATES.some((t) => t.reminders.includes('antibiotic_before_incision'))).toBe(true);
    expect(antibioticReminderCannotClear([drugRow()], [])).toBe(true);
  });

  test('one marked drug that is offered is enough; one that is switched off is not', () => {
    expect(antibioticReminderCannotClear([drugRow(), antibiotic], [])).toBe(false);
    expect(antibioticReminderCannotClear([drugRow(), { ...antibiotic, active: false }], [])).toBe(true);
  });

  test('own templates: only one in use with the antibiotic reminder makes it matter', () => {
    expect(antibioticReminderCannotClear([drugRow()], [template(['round_overdue'])])).toBe(false);
    expect(antibioticReminderCannotClear([drugRow()], [template(['antibiotic_before_incision'])])).toBe(true);
    expect(antibioticReminderCannotClear([drugRow()], [template(['antibiotic_before_incision'], false)])).toBe(false);
    expect(antibioticReminderCannotClear([drugRow(), antibiotic], [template(['antibiotic_before_incision'])])).toBe(false);
  });

  test('it marks nothing: the rows are left as they were', () => {
    const rows = [drugRow()];
    const before = JSON.stringify(rows);
    antibioticReminderCannotClear(rows, []);
    expect(JSON.stringify(rows)).toBe(before);
  });
});

describe('templates', () => {
  test('a template holds step order, drug buttons and reminders, and no dose', () => {
    expect(Object.keys(emptyTemplateDraft(0)).sort()).toEqual(
      ['active', 'drugButtons', 'key', 'name', 'position', 'reminders', 'steps', 'technique'].sort(),
    );
  });

  test('steps move up and down and stop at the ends', () => {
    expect(moved(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moved(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moved(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });

  test('buttons and reminders toggle', () => {
    expect(toggled(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggled(['a', 'b'], 'a')).toEqual(['b']);
  });

  test('a name and at least one step are needed; a step is in the order once', () => {
    expect(readTemplateDraft(emptyTemplateDraft(0), [])).toEqual({
      ok: false,
      errors: ['Type a name for the template.', 'Add at least one step.'],
    });
    const twice = readTemplateDraft({ ...emptyTemplateDraft(0), name: 'X', steps: ['incision', 'incision'] }, []);
    expect(twice.ok).toBe(false);
  });

  test('what is saved passes the server check', () => {
    const read = readTemplateDraft(
      { ...emptyTemplateDraft(2), name: 'Hand block', technique: '', steps: ['anesthesia_start', 'incision'], drugButtons: ['lidocaine'], reminders: ['round_overdue'] },
      ['spinal'],
    );
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.value.key).toBe('hand_block');
      expect(read.value.technique).toBeNull();
      expect(validateTemplateInput(read.value).ok).toBe(true);
    }
  });

  test('the built-in drafts can be saved as the starting point', () => {
    const rows = builtInTemplateInputs();
    expect(rows.map((r) => r.key)).toEqual(TEMPLATES.map((t) => t.key));
    for (const r of rows) expect(validateTemplateInput(r).ok).toBe(true);
  });

  test('an edit starts from the saved row and keeps its key', () => {
    const saved = { key: 'spinal', name: 'Spinal', technique: null, steps: ['anesthesia_start'], drugButtons: ['x'], reminders: [], active: true, position: 1 } as unknown as CaseTemplateRow;
    const draft = templateDraftFrom(saved);
    expect(draft.technique).toBe('');
    const read = readTemplateDraft({ ...draft, active: false }, ['spinal']);
    expect(read.ok && read.value.key).toBe('spinal');
    expect(read.ok && read.value.active).toBe(false);
  });

  test('the drugs offered as buttons: the own active rows, else the built-in list', () => {
    expect(drugChoices([])).toEqual(DRUG_LIST.map((d) => ({ key: d.key, name: d.name })));
    expect(drugChoices([drugRow(), drugRow({ id: 'id-2', key: 'off', name: 'Off', active: false })])).toEqual([
      { key: 'ketamine', name: 'Ketamine' },
    ]);
  });

  test('labels', () => {
    expect(stepsLine(['anesthesia_start', 'incision'])).toContain(' → ');
    expect(STEP_OPTIONS.length).toBeGreaterThan(5);
    expect(REMINDER_OPTIONS.map((r) => r.key)).toEqual(['round_overdue', 'antibiotic_before_incision']);
    expect(BUILT_IN_IN_USE).toContain('built-in list is used');
  });
});
