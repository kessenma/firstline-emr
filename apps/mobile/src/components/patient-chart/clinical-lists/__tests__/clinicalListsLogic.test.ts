// Tests for the phone's clinical-list rules: synced rows → items, every write checked with the
// shared validators, and the SQL each write runs against the local PowerSync table.
import {
  CODE_SYSTEMS,
  NO_KNOWN_ALLERGIES,
  draftFromItem,
  emptyDraft,
  listItemFromSyncRow,
  type ListItemRow,
  type ListItemSyncRow,
} from '@firstline/shared/clinical';
import {
  canEdit,
  canPickCode,
  canToggleActive,
  countsLine,
  draftDateError,
  draftWithCode,
  formatDateTyping,
  insertStatement,
  itemsFromSyncRows,
  planCreate,
  planEdit,
  planNoKnownAllergies,
  planRemove,
  planToggleActive,
  summarizeClinicalLists,
  updateStatement,
} from '../clinicalListsLogic';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-12-13T10:00:00.000Z';
const fixedId = () => '22222222-2222-4222-8222-222222222222';

let seq = 0;
function syncRow(over: Partial<ListItemSyncRow>): ListItemSyncRow {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    patient_id: PATIENT,
    kind: 'problem',
    text: 'Asthma',
    code_system: null,
    code: null,
    code_display: null,
    status: 'active',
    start_date: null,
    end_date: null,
    reaction: null,
    severity: null,
    dose_text: null,
    relation: null,
    note: null,
    source: 'clinician',
    recorded_by_id: null,
    recorded_by_name: null,
    created_at: `2026-12-0${(seq % 9) + 1} 08:00:00+00`,
    updated_at: `2026-12-0${(seq % 9) + 1} 08:00:00+00`,
    ...over,
  };
}
const item = (over: Partial<ListItemSyncRow>): ListItemRow => listItemFromSyncRow(syncRow(over));
const nka = () =>
  item({
    kind: 'allergy',
    text: NO_KNOWN_ALLERGIES.text,
    code_system: NO_KNOWN_ALLERGIES.codeSystem,
    code: NO_KNOWN_ALLERGIES.code,
    code_display: NO_KNOWN_ALLERGIES.codeDisplay,
  });

describe('itemsFromSyncRows', () => {
  it('drops unknown kinds and removed rows, keeps order and maps Postgres timestamps', () => {
    const rows = [
      syncRow({ text: 'Kept', created_at: '2026-12-01 08:00:00+00' }),
      syncRow({ kind: 'vaccine' as never, text: 'Unknown kind' }),
      syncRow({ status: 'entered_in_error', text: 'Removed' }),
    ];
    const items = itemsFromSyncRows(rows as unknown as Record<string, unknown>[]);
    expect(items.map((i) => i.text)).toEqual(['Kept']);
    expect(items[0].createdAt).toBe('2026-12-01T08:00:00Z');
  });

  it('returns [] before the first result', () => {
    expect(itemsFromSyncRows(undefined)).toEqual([]);
  });
});

describe('SQL statements', () => {
  it('insert lists every column with a placeholder each', () => {
    const row = syncRow({});
    const st = insertStatement(row);
    expect(st.sql.startsWith('INSERT INTO patient_list_items (id, patient_id, kind')).toBe(true);
    expect(st.sql.match(/\?/g)).toHaveLength(Object.keys(row).length);
    expect(st.params[0]).toBe(row.id);
  });

  it('update sets only the given columns, id last', () => {
    const st = updateStatement('abc', { status: 'inactive', updated_at: NOW });
    expect(st).toEqual({
      sql: 'UPDATE patient_list_items SET status = ?, updated_at = ? WHERE id = ?',
      params: ['inactive', NOW, 'abc'],
    });
  });
});

describe('planCreate', () => {
  it('inserts a clinician row with a client id, active status and the kind fields', () => {
    const draft = { ...emptyDraft(), text: ' Metformin ', doseText: '500 mg twice daily' };
    const plan = planCreate('medication', draft, [], PATIENT, NOW, fixedId);
    expect(plan.ok).toBe(true);
    if (!plan.ok || !plan.statement) throw new Error('expected a statement');
    const cols = plan.statement.sql.match(/\(([^)]+)\)/)![1].split(', ');
    const row = Object.fromEntries(cols.map((c, i) => [c, plan.statement!.params[i]]));
    expect(row).toMatchObject({
      id: fixedId(),
      patient_id: PATIENT,
      kind: 'medication',
      text: 'Metformin',
      dose_text: '500 mg twice daily',
      status: 'active',
      source: 'clinician',
      created_at: NOW,
      updated_at: NOW,
      recorded_by_id: null,
    });
  });

  it('adds a medicine straight to previous when the switch is on', () => {
    const plan = planCreate('medication', { ...emptyDraft(), text: 'Aspirin', inactive: true }, [], PATIENT, NOW, fixedId);
    if (!plan.ok || !plan.statement) throw new Error('expected a statement');
    expect(plan.statement.params).toContain('inactive');
  });

  it('refuses empty text with the shared message', () => {
    expect(planCreate('surgery', emptyDraft(), [], PATIENT, NOW)).toEqual({
      ok: false,
      error: 'Enter the surgery.',
    });
  });

  it('refuses a real allergy while "no known allergies" is active (Q24)', () => {
    const plan = planCreate('allergy', { ...emptyDraft(), text: 'Penicillin' }, [nka()], PATIENT, NOW);
    expect(plan.ok).toBe(false);
  });

  it('refuses a half-typed date with a readable message', () => {
    const plan = planCreate('problem', { ...emptyDraft(), text: 'Asthma', startDate: '2026-1' }, [], PATIENT, NOW);
    expect(plan).toEqual({ ok: false, error: 'Onset: enter the date as YYYY-MM-DD, or leave it empty.' });
  });

  it('never writes kind fields of another kind', () => {
    const plan = planCreate(
      'problem',
      { ...emptyDraft(), text: 'Asthma', doseText: 'x', reaction: 'y', relation: 'z' },
      [],
      PATIENT,
      NOW,
      fixedId,
    );
    if (!plan.ok || !plan.statement) throw new Error('expected a statement');
    const cols = plan.statement.sql.match(/\(([^)]+)\)/)![1].split(', ');
    const row = Object.fromEntries(cols.map((c, i) => [c, plan.statement!.params[i]]));
    expect(row.dose_text).toBeNull();
    expect(row.reaction).toBeNull();
    expect(row.relation).toBeNull();
  });
});

describe('planNoKnownAllergies', () => {
  it('inserts the reserved row while no allergy is active', () => {
    const plan = planNoKnownAllergies([], PATIENT, NOW, fixedId);
    if (!plan.ok || !plan.statement) throw new Error('expected a statement');
    expect(plan.statement.params).toEqual(
      expect.arrayContaining([NO_KNOWN_ALLERGIES.code, NO_KNOWN_ALLERGIES.codeSystem, 'allergy']),
    );
  });

  it('is refused while a real allergy is active, or already recorded', () => {
    expect(planNoKnownAllergies([item({ kind: 'allergy', text: 'Sulfa' })], PATIENT, NOW).ok).toBe(false);
    expect(planNoKnownAllergies([nka()], PATIENT, NOW).ok).toBe(false);
  });

  it('is allowed again after the allergy was marked inactive', () => {
    expect(planNoKnownAllergies([item({ kind: 'allergy', text: 'Sulfa', status: 'inactive' })], PATIENT, NOW).ok).toBe(true);
  });
});

describe('planEdit', () => {
  const coded = item({
    kind: 'problem',
    text: 'Diabetes',
    code_system: CODE_SYSTEMS.icd10cm,
    code: 'E11.9',
    code_display: 'Type 2 diabetes mellitus without complications',
  });

  it('writes only the changed columns and keeps a web code untouched', () => {
    const plan = planEdit(coded, { ...draftFromItem(coded), text: 'Type 2 diabetes' }, NOW);
    expect(plan).toEqual({
      ok: true,
      statement: {
        sql: 'UPDATE patient_list_items SET text = ?, updated_at = ? WHERE id = ?',
        params: ['Type 2 diabetes', NOW, coded.id],
      },
    });
  });

  it('keeps an imported non-ICD code too', () => {
    const snomed = item({ kind: 'allergy', text: 'Peanut', code_system: CODE_SYSTEMS.snomed, code: '91935009' });
    const plan = planEdit(snomed, { ...draftFromItem(snomed), reaction: 'Hives' }, NOW);
    if (!plan.ok || !plan.statement) throw new Error('expected a statement');
    expect(plan.statement.sql).toBe('UPDATE patient_list_items SET reaction = ?, updated_at = ? WHERE id = ?');
  });

  it('returns no statement when nothing changed', () => {
    expect(planEdit(coded, draftFromItem(coded), NOW)).toEqual({ ok: true, statement: null });
  });

  it('clears a field set to empty', () => {
    const med = item({ kind: 'medication', text: 'Metformin', dose_text: '500 mg' });
    const plan = planEdit(med, { ...draftFromItem(med), doseText: '' }, NOW);
    if (!plan.ok || !plan.statement) throw new Error('expected a statement');
    expect(plan.statement.params).toEqual([null, NOW, med.id]);
  });
});

describe('problem codes picked on the phone (Q42)', () => {
  const E119 = { code: 'E11.9', display: 'Type 2 diabetes mellitus without complications' };
  const E1165 = { code: 'E11.65', display: 'Type 2 diabetes mellitus with hyperglycemia' };

  it('a picked code fills empty text and follows later picks, typed text stays', () => {
    const picked = draftWithCode(emptyDraft(), E119);
    expect(picked.code).toEqual({ code: 'E11.9', description: E119.display });
    expect(picked.text).toBe(E119.display);
    expect(draftWithCode(picked, E1165).text).toBe(E1165.display);
    const typed = draftWithCode({ ...emptyDraft(), text: 'Diabetes' }, E119);
    expect(typed.text).toBe('Diabetes');
    expect(draftWithCode(typed, null)).toEqual({ ...typed, code: null });
    expect(draftWithCode(picked, null)).toEqual({ ...picked, code: null, text: '' });
  });

  it('is stored in the same columns as a code picked on the web', () => {
    const plan = planCreate('problem', draftWithCode(emptyDraft(), E119), [], PATIENT, NOW, fixedId);
    if (!plan.ok || !plan.statement) throw new Error('expected a statement');
    const cols = plan.statement.sql.match(/\(([^)]*)\)/)![1].split(', ');
    const value = (c: string) => plan.statement!.params[cols.indexOf(c)];
    expect(value('code_system')).toBe(CODE_SYSTEMS.icd10cm);
    expect(value('code')).toBe('E11.9');
    expect(value('code_display')).toBe(E119.display);
    expect(value('text')).toBe(E119.display);
  });

  it('changing or removing a code on an edit writes the three code columns together', () => {
    const coded = item({
      kind: 'problem',
      text: 'Diabetes',
      code_system: CODE_SYSTEMS.icd10cm,
      code: 'E11.9',
      code_display: E119.display,
    });
    const changed = planEdit(coded, draftWithCode(draftFromItem(coded), E1165), NOW);
    if (!changed.ok || !changed.statement) throw new Error('expected a statement');
    expect(changed.statement.sql).toBe(
      'UPDATE patient_list_items SET code_system = ?, code = ?, code_display = ?, updated_at = ? WHERE id = ?',
    );
    expect(changed.statement.params).toEqual([CODE_SYSTEMS.icd10cm, 'E11.65', E1165.display, NOW, coded.id]);
    const removed = planEdit(coded, draftWithCode(draftFromItem(coded), null), NOW);
    if (!removed.ok || !removed.statement) throw new Error('expected a statement');
    expect(removed.statement.params).toEqual([null, null, null, NOW, coded.id]);
  });

  it('only problems with no code or an ICD-10 code get the picker', () => {
    expect(canPickCode('problem', null)).toBe(true);
    expect(canPickCode('problem', item({ kind: 'problem' }))).toBe(true);
    expect(canPickCode('problem', item({ kind: 'problem', code_system: CODE_SYSTEMS.icd10, code: 'I10' }))).toBe(true);
    expect(canPickCode('problem', item({ kind: 'problem', code_system: CODE_SYSTEMS.snomed, code: '44054006' }))).toBe(false);
    expect(canPickCode('surgery', null)).toBe(false);
    expect(canPickCode('allergy', null)).toBe(false);
  });
});

describe('planToggleActive / planRemove', () => {
  it('stopping a medicine fills today as the end date', () => {
    const med = item({ kind: 'medication', text: 'Metformin' });
    const plan = planToggleActive(med, [med], '2026-12-13', NOW);
    expect(plan).toEqual({
      ok: true,
      statement: {
        sql: 'UPDATE patient_list_items SET status = ?, end_date = ?, updated_at = ? WHERE id = ?',
        params: ['inactive', '2026-12-13', NOW, med.id],
      },
    });
  });

  it('making a stopped medicine current again clears the end date', () => {
    const med = item({ kind: 'medication', text: 'Metformin', status: 'inactive', end_date: '2026-11-01' });
    const plan = planToggleActive(med, [med], '2026-12-13', NOW);
    if (!plan.ok || !plan.statement) throw new Error('expected a statement');
    expect(plan.statement.params).toEqual(['active', null, NOW, med.id]);
  });

  it('marking a surgery inactive sets no end date (surgeries have none)', () => {
    const s = item({ kind: 'surgery', text: 'Appendectomy' });
    const plan = planToggleActive(s, [s], '2026-12-13', NOW);
    if (!plan.ok || !plan.statement) throw new Error('expected a statement');
    expect(plan.statement.sql).toBe('UPDATE patient_list_items SET status = ?, updated_at = ? WHERE id = ?');
  });

  it('"no known allergies" cannot come back while a real allergy is active', () => {
    const oldNka = { ...nka(), status: 'inactive' as const };
    const real = item({ kind: 'allergy', text: 'Sulfa' });
    expect(canToggleActive(oldNka, [oldNka, real])).toBe(false);
    expect(planToggleActive(oldNka, [oldNka, real], '2026-12-13', NOW).ok).toBe(false);
    expect(canToggleActive(oldNka, [oldNka])).toBe(true);
  });

  it('remove marks the row entered in error, never deletes', () => {
    const p = item({ text: 'Asthma' });
    const plan = planRemove(p, NOW);
    if (!plan.ok || !plan.statement) throw new Error('expected a statement');
    expect(plan.statement.sql).toBe('UPDATE patient_list_items SET status = ?, updated_at = ? WHERE id = ?');
    expect(plan.statement.params).toEqual(['entered_in_error', NOW, p.id]);
    expect(plan.statement.sql).not.toMatch(/DELETE/);
  });

  it('the "no known allergies" row has nothing to edit', () => {
    expect(canEdit(nka())).toBe(false);
    expect(canEdit(item({}))).toBe(true);
  });
});

describe('dates', () => {
  it('formats digits as they are typed', () => {
    expect(formatDateTyping('2026')).toBe('2026');
    expect(formatDateTyping('20261')).toBe('2026-1');
    expect(formatDateTyping('2026121')).toBe('2026-12-1');
    expect(formatDateTyping('2026-12-13x9')).toBe('2026-12-13');
  });

  it('keeps the digits of an Arabic or Persian pad (they used to be dropped)', () => {
    expect(formatDateTyping('٢٠٢٦١٢١٣')).toBe('2026-12-13');
    expect(formatDateTyping('۲۰۲۶۱۲')).toBe('2026-12');
  });

  it('flags impossible dates only in fields the kind shows', () => {
    expect(draftDateError('medication', { ...emptyDraft(), endDate: '2026-02-30' })).toBe(
      'Stopped: enter the date as YYYY-MM-DD, or leave it empty.',
    );
    expect(draftDateError('family_history', { ...emptyDraft(), startDate: 'junk' })).toBeNull();
    expect(draftDateError('problem', { ...emptyDraft(), startDate: '2026-02-28' })).toBeNull();
  });
});

describe('summarizeClinicalLists', () => {
  it('puts active allergies first and counts active rows per list', () => {
    const items = [
      item({ text: 'Asthma' }),
      item({ text: 'Old', status: 'inactive' }),
      item({ kind: 'surgery', text: 'Appendectomy' }),
      item({ kind: 'allergy', text: 'Penicillin' }),
      item({ kind: 'allergy', text: 'Latex', status: 'inactive' }),
      item({ kind: 'medication', text: 'Metformin' }),
      item({ kind: 'medication', text: 'Insulin' }),
    ];
    const s = summarizeClinicalLists(items);
    expect(s.activeAllergies).toEqual(['Penicillin']);
    expect(s.noKnownAllergies).toBe(false);
    expect(s.allergiesUnrecorded).toBe(false);
    expect(countsLine(s)).toBe('Problems 1 · Surgeries 1 · Medicines 2');
    expect(s.totalActive).toBe(5);
  });

  it('tells "no known allergies" from nothing recorded', () => {
    expect(summarizeClinicalLists([nka()])).toMatchObject({
      activeAllergies: [],
      noKnownAllergies: true,
      allergiesUnrecorded: false,
    });
    const empty = summarizeClinicalLists([]);
    expect(empty.allergiesUnrecorded).toBe(true);
    expect(countsLine(empty)).toBe('');
  });
});
