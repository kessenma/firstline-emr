// View-model tests for the phone's clinical lists: the add/edit sheet, status changes, remove
// with confirmation and "no known allergies", with the local write and dialogs injected.
import { renderHook, act } from '@testing-library/react-native';
import {
  NO_KNOWN_ALLERGIES,
  listItemFromSyncRow,
  type ListItemRow,
  type ListItemSyncRow,
} from '@firstline/shared/clinical';

jest.mock('../clinicalListsStore', () => ({ runLocalStatement: jest.fn() }));

import { useClinicalListsViewModel, type ClinicalListsDeps } from '../useClinicalListsViewModel';
import type { LocalStatement } from '../clinicalListsLogic';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-13T10:00:00.000Z');

function row(over: Partial<ListItemSyncRow>): ListItemRow {
  return listItemFromSyncRow({
    id: '33333333-3333-4333-8333-333333333333',
    patient_id: PATIENT,
    kind: 'problem',
    text: 'Asthma',
    status: 'active',
    source: 'clinician',
    created_at: '2026-12-01T08:00:00Z',
    updated_at: '2026-12-01T08:00:00Z',
    ...over,
  });
}

function setup(items: ListItemRow[], deps: Partial<ClinicalListsDeps> = {}) {
  const run = jest.fn<Promise<void>, [LocalStatement]>().mockResolvedValue(undefined);
  const confirm = jest.fn().mockResolvedValue(true);
  const notify = jest.fn();
  const hook = renderHook(
    ({ list }: { list: ListItemRow[] }) =>
      useClinicalListsViewModel(
        { patientId: PATIENT, items: list, loading: false, error: null },
        { run, confirm, notify, now: () => NOW, ...deps },
      ),
    { initialProps: { list: items } },
  );
  return { ...hook, run, confirm, notify };
}

describe('useClinicalListsViewModel', () => {
  it('groups rows into the five lists in the web order', () => {
    const { result } = setup([
      row({ id: 'a1', kind: 'medication', text: 'Metformin' }),
      row({ id: 'a2', kind: 'problem', text: 'Asthma', status: 'inactive' }),
    ]);
    expect(result.current.sections.map((s) => s.kind)).toEqual([
      'problem',
      'surgery',
      'family_history',
      'allergy',
      'medication',
    ]);
    expect(result.current.sections[0].inactive.map((i) => i.text)).toEqual(['Asthma']);
    expect(result.current.sections[4].active.map((i) => i.text)).toEqual(['Metformin']);
  });

  it('adds through the sheet: validation error first, then a local insert and the sheet closes', async () => {
    const { result, run } = setup([]);
    act(() => result.current.startAdd('surgery'));
    expect(result.current.form).toMatchObject({ visible: true, kind: 'surgery', mode: 'add' });

    await act(() => result.current.submitForm());
    expect(result.current.form.error).toBe('Enter the surgery.');
    expect(run).not.toHaveBeenCalled();

    act(() => result.current.setDraft({ ...result.current.form.draft, text: 'Appendectomy', startDate: '2019-05-02' }));
    expect(result.current.form.error).toBeNull();
    await act(() => result.current.submitForm());
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0].sql).toMatch(/^INSERT INTO patient_list_items/);
    expect(run.mock.calls[0][0].params).toEqual(
      expect.arrayContaining([PATIENT, 'surgery', 'Appendectomy', '2019-05-02', 'clinician']),
    );
    expect(result.current.form.visible).toBe(false);
  });

  it('keeps the sheet open with a message when the local write fails', async () => {
    const { result, run } = setup([]);
    run.mockRejectedValueOnce(new Error('database is locked'));
    act(() => result.current.startAdd('problem'));
    act(() => result.current.setDraft({ ...result.current.form.draft, text: 'Asthma' }));
    await act(() => result.current.submitForm());
    expect(result.current.form.visible).toBe(true);
    expect(result.current.form.error).toBe("Couldn't save on this phone: database is locked");
  });

  it('edits only what changed, compared with the row as the sheet opened it', async () => {
    const med = row({ id: 'm1', kind: 'medication', text: 'Metformin', dose_text: '500 mg' });
    const { result, run, rerender } = setup([med]);
    act(() => result.current.startEdit(med));
    expect(result.current.form.draft.doseText).toBe('500 mg');
    // The web changes the note while the sheet is open; the phone only touches the dose.
    rerender({ list: [{ ...med, note: 'Changed on web' }] });
    act(() => result.current.setDraft({ ...result.current.form.draft, doseText: '1 g' }));
    await act(() => result.current.submitForm());
    expect(run).toHaveBeenCalledWith({
      sql: 'UPDATE patient_list_items SET dose_text = ?, updated_at = ? WHERE id = ?',
      params: ['1 g', NOW.toISOString(), 'm1'],
    });
  });

  it('closes without writing when nothing changed', async () => {
    const p = row({ id: 'p1' });
    const { result, run } = setup([p]);
    act(() => result.current.startEdit(p));
    await act(() => result.current.submitForm());
    expect(run).not.toHaveBeenCalled();
    expect(result.current.form.visible).toBe(false);
  });

  it('stops a medicine with today as the end date', async () => {
    const med = row({ id: 'm1', kind: 'medication', text: 'Metformin' });
    const { result, run } = setup([med]);
    await act(() => result.current.toggleActive(med));
    expect(run.mock.calls[0][0].params).toEqual(['inactive', '2026-12-13', NOW.toISOString(), 'm1']);
    expect(result.current.busyId).toBeNull();
  });

  it('asks before removing and does nothing when cancelled', async () => {
    const p = row({ id: 'p1', text: 'Asthma' });
    const { result, run, confirm } = setup([p]);
    confirm.mockResolvedValueOnce(false);
    await act(() => result.current.askRemove(p));
    expect(confirm).toHaveBeenCalledWith('Remove this problem?', expect.stringContaining('"Asthma"'), 'Remove');
    expect(run).not.toHaveBeenCalled();

    await act(() => result.current.askRemove(p));
    expect(run.mock.calls[0][0].params).toEqual(['entered_in_error', NOW.toISOString(), 'p1']);
  });

  it('records "no known allergies" in one tap, then disables adding an allergy', async () => {
    const { result, run, rerender } = setup([]);
    expect(result.current.allergies.canRecordNka).toBe(true);
    await act(() => result.current.recordNoKnownAllergies());
    expect(run.mock.calls[0][0].params).toEqual(expect.arrayContaining([NO_KNOWN_ALLERGIES.code, 'allergy']));

    rerender({
      list: [
        row({
          id: 'n1',
          kind: 'allergy',
          text: NO_KNOWN_ALLERGIES.text,
          code: NO_KNOWN_ALLERGIES.code,
          code_system: NO_KNOWN_ALLERGIES.codeSystem,
        }),
      ],
    });
    expect(result.current.allergies.canAddAllergy).toBe(false);
    expect(result.current.allergies.canRecordNka).toBe(false);
  });

  it('reports a refused status change instead of writing', async () => {
    const oldNka = row({
      id: 'n1',
      kind: 'allergy',
      text: NO_KNOWN_ALLERGIES.text,
      code: NO_KNOWN_ALLERGIES.code,
      code_system: NO_KNOWN_ALLERGIES.codeSystem,
      status: 'inactive',
    });
    const real = row({ id: 'a1', kind: 'allergy', text: 'Sulfa' });
    const { result, run, notify } = setup([oldNka, real]);
    await act(() => result.current.toggleActive(oldNka));
    expect(run).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith("Couldn't change the status", expect.any(String));
  });
});
