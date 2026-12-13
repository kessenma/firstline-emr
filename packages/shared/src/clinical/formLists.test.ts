// Moved with the helpers from apps/mobile/src/utils/__tests__/patientFormListItems.test.ts.
import { describe, expect, it } from "bun:test";
import { NO_KNOWN_ALLERGIES } from "./constants";
import { validateCreateListItems } from "./api";
import {
  CSV_LIST_COLUMNS,
  CSV_OPTIONAL_LIST_COLUMNS,
  allergyItemsFromText,
  csvListCells,
  csvRowListItems,
  csvRowPreview,
  draftTextToFormLists,
  draftTextToListItems,
  emptyFormLists,
  formListItems,
  formListsDateError,
  formListsToDraftText,
  hasListContent,
  isNoMedicationAnswer,
  isUnansweredAllergies,
  listItemsError,
  parseDraftLine,
  uniqueEntries,
  type FormLists,
} from "./formLists";

const lists = (over: Partial<FormLists>): FormLists => ({ ...emptyFormLists(), ...over });
const nka = expect.objectContaining({
  kind: 'allergy',
  code: NO_KNOWN_ALLERGIES.code,
  codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
  text: NO_KNOWN_ALLERGIES.text,
});

describe('uniqueEntries', () => {
  it('trims, drops empties and case-folded repeats, keeps order', () => {
    expect(uniqueEntries([' Metformin ', '', 'metformin', 'Aspirin', '  '])).toEqual([
      'Metformin',
      'Aspirin',
    ]);
  });
});

describe('formListItems', () => {
  it('makes one row per entry of each kind, in the chart order', () => {
    const items = formListItems(
      lists({
        problems: ['Hypertension'],
        surgeries: ['Appendectomy'],
        familyHistory: ['Diabetes (mother)'],
        allergyAnswer: 'yes',
        allergies: ['Penicillin'],
        medicationAnswer: 'yes',
        medications: ['Metformin 500 mg', 'Aspirin'],
      }),
    );
    expect(items.map((i) => [i.kind, i.text])).toEqual([
      ['problem', 'Hypertension'],
      ['surgery', 'Appendectomy'],
      ['family_history', 'Diabetes (mother)'],
      ['allergy', 'Penicillin'],
      ['medication', 'Metformin 500 mg'],
      ['medication', 'Aspirin'],
    ]);
    expect(items.every((i) => i.status === 'active')).toBe(true);
    expect(validateCreateListItems({ items }).ok).toBe(true);
  });

  it('an empty form makes no rows', () => {
    expect(formListItems(emptyFormLists())).toEqual([]);
    expect(formListItems(lists({ problems: ['', '  '], medicationAnswer: 'yes', medications: [''] }))).toEqual([]);
  });

  it('"No allergies" is the no-known-allergies row', () => {
    expect(formListItems(lists({ allergyAnswer: 'none' }))).toEqual([nka]);
  });

  it('"No allergies" typed into the list means the same as the answer', () => {
    expect(formListItems(lists({ allergyAnswer: 'yes', allergies: ['no allergies'] }))).toEqual([nka]);
  });

  it('a real allergy wins over a typed "none"', () => {
    const items = formListItems(lists({ allergyAnswer: 'yes', allergies: ['None', 'Latex'] }));
    expect(items.map((i) => i.text)).toEqual(['Latex']);
  });

  it('entries kept while the answer is "No" or unanswered make no rows', () => {
    expect(formListItems(lists({ medicationAnswer: 'no', medications: ['Aspirin'] }))).toEqual([]);
    expect(formListItems(lists({ allergyAnswer: '', allergies: ['Latex'] }))).toEqual([]);
  });
});

describe('drafts keep text', () => {
  const full = lists({
    problems: ['Hypertension', 'Asthma'],
    surgeries: ['Appendectomy'],
    familyHistory: ['Heart disease'],
    allergyAnswer: 'yes',
    allergies: ['Penicillin'],
    medicationAnswer: 'yes',
    medications: ['Metformin 500 mg, twice daily', 'Aspirin'],
  });

  it('joins each list with newlines', () => {
    expect(formListsToDraftText(full)).toEqual({
      pmhx: 'Hypertension\nAsthma',
      pshx: 'Appendectomy',
      famhx: 'Heart disease',
      allergies: 'Penicillin',
      current_meds: 'Metformin 500 mg, twice daily\nAspirin',
    });
  });

  it('stores "No allergies" for the no-known-allergies answer and null for empty lists', () => {
    expect(formListsToDraftText(lists({ allergyAnswer: 'none' }))).toEqual({
      pmhx: null,
      pshx: null,
      famhx: null,
      allergies: 'No allergies',
      current_meds: null,
    });
  });

  it('reads back into the same lists', () => {
    // Entries without a date or relation read back with empty details.
    expect(draftTextToFormLists(formListsToDraftText(full))).toEqual({ ...full, surgeryDates: [''], familyRelations: [''] });
    expect(draftTextToFormLists({ allergies: 'No allergies' })).toEqual(lists({ allergyAnswer: 'none' }));
  });

  it('reads an old draft without the history columns', () => {
    expect(draftTextToFormLists({ current_meds: 'Aspirin', allergies: null })).toEqual(
      lists({ medicationAnswer: 'yes', medications: ['Aspirin'] }),
    );
  });

  it('a draft converts to the same rows as the form on publish', () => {
    expect(draftTextToListItems(formListsToDraftText(full))).toEqual(formListItems(full));
    expect(draftTextToListItems(formListsToDraftText(full))).toHaveLength(7);
  });

  it('old free text in a draft splits on newline and ";"', () => {
    expect(draftTextToListItems({ current_meds: 'Ibuprofen; Paracetamol\nAspirin' }).map((i) => i.text)).toEqual([
      'Ibuprofen',
      'Paracetamol',
      'Aspirin',
    ]);
  });

  it('hasListContent sees any filled list', () => {
    expect(hasListContent(emptyFormLists())).toBe(false);
    expect(hasListContent(lists({ familyHistory: ['Asthma'] }))).toBe(true);
    expect(hasListContent(lists({ allergyAnswer: 'none' }))).toBe(true);
  });
});

describe('allergyItemsFromText', () => {
  it.each(['No allergies', 'none', 'NKA', 'no known allergies'])('%s → no-known-allergies row', (cell) => {
    expect(allergyItemsFromText(cell)).toEqual([nka]);
  });

  it('empty → no rows', () => {
    expect(allergyItemsFromText('')).toEqual([]);
    expect(allergyItemsFromText(null)).toEqual([]);
  });
});

describe('csvRowListItems', () => {
  it('a cell with two medicines split on ";" gives two rows', () => {
    expect(csvRowListItems({ currentMeds: 'Ibuprofen; Paracetamol', allergies: '' })).toEqual([
      { kind: 'medication', text: 'Ibuprofen', status: 'active' },
      { kind: 'medication', text: 'Paracetamol', status: 'active' },
    ]);
  });

  it('empty cells make no rows (no "Unknown" allergy)', () => {
    expect(csvRowListItems({ currentMeds: '', allergies: '' })).toEqual([]);
    expect(csvRowListItems({})).toEqual([]);
  });

  it.each(['None', 'none', 'N/A', '-'])('"%s" in medicines makes no row', (cell) => {
    expect(csvRowListItems({ currentMeds: cell })).toEqual([]);
  });

  it('"No allergies" is the no-known-allergies row', () => {
    expect(csvRowListItems({ allergies: 'No allergies' })).toEqual([nka]);
  });

  it('"Unknown" (what old phone builds wrote for an empty cell) makes no allergy row', () => {
    expect(csvRowListItems({ allergies: 'Unknown' })).toEqual([]);
    expect(csvRowListItems({ allergies: ' unknown ' })).toEqual([]);
    expect(csvRowListItems({ allergies: 'Unknown; Latex' }).map((i) => i.text)).toEqual(['Unknown', 'Latex']);
  });

  it('the whole-cell answers are exported for the server bridge', () => {
    expect(isNoMedicationAnswer('None')).toBe(true);
    expect(isNoMedicationAnswer('Aspirin')).toBe(false);
    expect(isNoMedicationAnswer(null)).toBe(false);
    expect(isUnansweredAllergies('UNKNOWN')).toBe(true);
    expect(isUnansweredAllergies('None')).toBe(false);
    expect(isUnansweredAllergies(undefined)).toBe(false);
  });

  it('"No allergies; Penicillin" keeps the allergy and drops the "no"', () => {
    expect(csvRowListItems({ allergies: 'No allergies; Penicillin' })).toEqual([
      { kind: 'allergy', text: 'Penicillin', status: 'active' },
    ]);
  });

  it('previews what the row creates', () => {
    expect(csvRowPreview({ currentMeds: 'Ibuprofen; Paracetamol', allergies: 'nkda' })).toEqual({
      problems: '',
      surgeries: '',
      familyHistory: '',
      medicines: 'Ibuprofen; Paracetamol',
      allergies: 'No known allergies',
    });
    expect(csvRowPreview({ currentMeds: 'None', allergies: '' })).toMatchObject({ medicines: '', allergies: '' });
    expect(csvRowPreview({ problems: 'Asthma; Gout', familyHistory: 'Diabetes (father)' })).toMatchObject({
      problems: 'Asthma; Gout',
      surgeries: '',
      familyHistory: 'Diabetes (father)',
    });
  });

  it('problems, surgeries and family history cells split like medicines, in chart order (Q67)', () => {
    expect(
      csvRowListItems({
        problems: 'Asthma; Type 2 diabetes',
        surgeries: 'Appendectomy',
        familyHistory: 'Diabetes (father)\nHypertension (mother)',
        currentMeds: 'Ibuprofen',
        allergies: 'Penicillin',
      }),
    ).toEqual([
      { kind: 'problem', text: 'Asthma', status: 'active' },
      { kind: 'problem', text: 'Type 2 diabetes', status: 'active' },
      { kind: 'surgery', text: 'Appendectomy', status: 'active' },
      { kind: 'family_history', text: 'Diabetes (father)', status: 'active' },
      { kind: 'family_history', text: 'Hypertension (mother)', status: 'active' },
      { kind: 'allergy', text: 'Penicillin', status: 'active' },
      { kind: 'medication', text: 'Ibuprofen', status: 'active' },
    ]);
  });

  it.each(['', 'None', 'n/a', '-'])('a history cell of "%s" makes no row', (cell) => {
    expect(csvRowListItems({ problems: cell, surgeries: cell, familyHistory: cell })).toEqual([]);
  });

  it('the same row from the web and phone forms and from the CSV gives the same items', () => {
    const fromCsv = csvRowListItems({ problems: 'Asthma', surgeries: 'Appendectomy', familyHistory: 'Gout' });
    const fromForm = formListItems(lists({ problems: ['Asthma'], surgeries: ['Appendectomy'], familyHistory: ['Gout'] }));
    expect(fromCsv).toEqual(fromForm);
  });

  it('csvListCells reads the five columns; missing ones are empty', () => {
    expect(csvListCells({ problems: 'Asthma', currentMeds: 'A', firstName: 'X' })).toEqual({
      problems: 'Asthma',
      surgeries: '',
      familyHistory: '',
      currentMeds: 'A',
      allergies: '',
    });
    expect([...CSV_OPTIONAL_LIST_COLUMNS]).toEqual(['problems', 'surgeries', 'familyHistory']);
    expect(CSV_LIST_COLUMNS.filter((c) => !(CSV_OPTIONAL_LIST_COLUMNS as readonly string[]).includes(c))).toEqual([
      'currentMeds',
      'allergies',
    ]);
  });
});

describe('listItemsError', () => {
  it('null for valid or no items', () => {
    expect(listItemsError([])).toBeNull();
    expect(listItemsError([{ kind: 'problem', text: 'Asthma' }])).toBeNull();
  });

  it('reports what the API would refuse', () => {
    expect(listItemsError([{ kind: 'problem', text: 'x'.repeat(2001) }])).toMatch(/text/);
  });
});

describe('surgery date and family relation on the create forms (Q68)', () => {
  const withDetails = lists({
    surgeries: ['Appendectomy', 'Knee arthroscopy', ''],
    surgeryDates: ['2019-04-01', '', '2020-01-01'],
    familyHistory: ['Diabetes', 'Heart disease'],
    familyRelations: ['Mother', ''],
  });

  it('a draft line carries its detail as a tag; entries without one stay plain', () => {
    expect(formListsToDraftText(withDetails)).toMatchObject({
      pshx: 'Appendectomy [date: 2019-04-01]\nKnee arthroscopy',
      famhx: 'Diabetes [relation: Mother]\nHeart disease',
    });
  });

  it('reads back into the same entries and details (draft reopen)', () => {
    expect(draftTextToFormLists(formListsToDraftText(withDetails))).toMatchObject({
      surgeries: ['Appendectomy', 'Knee arthroscopy'],
      surgeryDates: ['2019-04-01', ''],
      familyHistory: ['Diabetes', 'Heart disease'],
      familyRelations: ['Mother', ''],
    });
  });

  it('older drafts (no tags) still load, with empty details', () => {
    expect(draftTextToFormLists({ pshx: 'Appendectomy\nHernia repair', famhx: 'Diabetes (father)' })).toMatchObject({
      surgeries: ['Appendectomy', 'Hernia repair'],
      surgeryDates: ['', ''],
      familyHistory: ['Diabetes (father)'],
      familyRelations: [''],
    });
  });

  it('publish and the direct create write the date and relation onto the rows', () => {
    const items = formListItems(withDetails);
    expect(items).toEqual([
      { kind: 'surgery', text: 'Appendectomy', status: 'active', startDate: '2019-04-01' },
      { kind: 'surgery', text: 'Knee arthroscopy', status: 'active' },
      { kind: 'family_history', text: 'Diabetes', status: 'active', relation: 'Mother' },
      { kind: 'family_history', text: 'Heart disease', status: 'active' },
    ]);
    expect(draftTextToListItems(formListsToDraftText(withDetails))).toEqual(items);
    expect(validateCreateListItems({ items }).ok).toBe(true);
  });

  it("a relation cannot break the line: ], ; and line breaks become spaces", () => {
    const t = formListsToDraftText(lists({ familyHistory: ['Asthma'], familyRelations: ['Aunt; mother\'s side]'] }));
    expect(t.famhx).toBe("Asthma [relation: Aunt mother's side]");
    expect(formListItems(lists({ familyHistory: ['Asthma'], familyRelations: ['Aunt; x'] }))[0].relation).toBe('Aunt x');
  });

  it('parseDraftLine leaves text that only looks like a tag alone', () => {
    expect(parseDraftLine('pshx', '[date: 2019-01-01]')).toEqual({ text: '[date: 2019-01-01]', detail: '' });
    expect(parseDraftLine('famhx', 'Diabetes (father)')).toEqual({ text: 'Diabetes (father)', detail: '' });
    expect(parseDraftLine('pshx', 'Appendectomy [relation: x]')).toEqual({ text: 'Appendectomy [relation: x]', detail: '' });
  });

  it('a half-typed or impossible surgery date gets a sentence; full dates and blanks pass', () => {
    expect(formListsDateError(withDetails)).toBeNull();
    expect(formListsDateError(lists({ surgeries: ['Hernia repair'], surgeryDates: ['2019-04'] }))).toBe(
      'Surgery date for "Hernia repair": enter the date as YYYY-MM-DD, or leave it empty.',
    );
    expect(formListsDateError(lists({ surgeries: ['A'], surgeryDates: ['2019-02-30'] }))).not.toBeNull();
    expect(formListsDateError(lists({ surgeries: [''], surgeryDates: ['bad'] }))).toBeNull();
  });
});
