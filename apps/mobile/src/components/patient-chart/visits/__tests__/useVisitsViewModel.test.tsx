// View-model tests for the phone's Visits block: the vitals sheet (add to the day's visit or a
// new one, edit one reading), remove with confirmation, with the local write and dialogs injected.
import { renderHook, act } from '@testing-library/react-native';
import type { EncounterRow, ObservationRow } from '@firstline/shared/visits';
import { clinicalDate } from '@firstline/shared/i18n';

jest.mock('../visitsStore', () => ({ runVisitStatements: jest.fn() }));

import { useVisitsViewModel, type VisitsDeps } from '../useVisitsViewModel';
import { encounterFromSyncRow, observationFromSyncRow, type LocalStatement } from '../visitsLogic';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const VISIT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOW = new Date(2026, 11, 13, 10, 0);

const todayVisit = encounterFromSyncRow({
  id: VISIT,
  patient_id: PATIENT,
  class: 'AMB',
  status: 'in_progress',
  start_at: new Date(2026, 11, 13, 8, 30).toISOString(),
  source: 'clinician',
  recorded_by_id: 'u1',
})!;

const pulse = observationFromSyncRow({
  id: 'o1',
  patient_id: PATIENT,
  encounter_id: VISIT,
  category: 'vital_signs',
  code_system: 'http://loinc.org',
  code: '8867-4',
  text: 'Pulse',
  value_num: '84',
  unit: '/min',
  effective_at: NOW.toISOString(),
  status: 'final',
  source: 'clinician',
  recorded_by_id: 'u1',
})!;

function setup(encounters: EncounterRow[], observations: ObservationRow[], deps: Partial<VisitsDeps> = {}) {
  const run = jest.fn<Promise<void>, [LocalStatement[]]>().mockResolvedValue(undefined);
  const confirm = jest.fn().mockResolvedValue(true);
  const notify = jest.fn();
  const undo = { removedLocally: jest.fn() };
  const readingUndo = { removedLocally: jest.fn() };
  const hook = renderHook(() =>
    useVisitsViewModel(
      { patientId: PATIENT, encounters, observations, noteIdsByEncounter: {}, loading: false, error: null },
      { run, confirm, notify, now: () => NOW, undo, readingUndo, ...deps },
    ),
  );
  return { ...hook, run, confirm, notify, undo, readingUndo };
}

describe('useVisitsViewModel', () => {
  it('says where vitals go and writes them into today\'s open visit', async () => {
    const { result, run } = setup([todayVisit], []);
    act(() => result.current.startAdd(null));
    expect(result.current.targetText).toMatch(/^Goes into today's in-person visit \(started /);
    act(() =>
      result.current.setDraft({ ...result.current.form.draft, temperature: { value: '37.9', unit: 'Cel' } }),
    );
    await act(async () => {
      await result.current.submitForm();
    });
    expect(run).toHaveBeenCalledTimes(1);
    const statements = run.mock.calls[0][0];
    expect(statements).toHaveLength(1);
    expect(statements[0].sql).toMatch(/^INSERT INTO patient_observations/);
    expect(statements[0].params).toContain(VISIT);
    expect(result.current.form.visible).toBe(false);
  });

  it('starts a new visit when there is none today, and keeps the sheet open on an error', async () => {
    const { result, run } = setup([], []);
    act(() => result.current.startAdd(null));
    expect(result.current.targetText).toBe('Starts a new in-person visit for today.');
    await act(async () => {
      await result.current.submitForm();
    });
    expect(result.current.form.error).toBe('Enter at least one vital sign.');
    expect(result.current.form.visible).toBe(true);
    act(() => result.current.setDraft({ ...result.current.form.draft, systolic: '120', diastolic: '80' }));
    await act(async () => {
      await result.current.submitForm();
    });
    expect(run.mock.calls[0][0].map((s) => s.sql.split(' ')[2])).toEqual(['patient_encounters', 'patient_observations']);
  });

  it('edits one reading and closes without writing when nothing changed', async () => {
    const { result, run } = setup([todayVisit], [pulse]);
    act(() => result.current.startEdit(pulse));
    expect(result.current.editTitle).toBe('Edit pulse');
    expect(result.current.form.draft.heart_rate.value).toBe('84');
    await act(async () => {
      await result.current.submitForm();
    });
    expect(run).not.toHaveBeenCalled();
    expect(result.current.form.visible).toBe(false);

    act(() => result.current.startEdit(pulse));
    act(() => result.current.setDraft({ ...result.current.form.draft, heart_rate: { value: '90', unit: '/min' } }));
    await act(async () => {
      await result.current.submitForm();
    });
    expect(run.mock.calls[0][0][0].params).toEqual([90, expect.any(String), 'o1']);
  });

  it('asks before removing, and does nothing when declined', async () => {
    const declined = setup([todayVisit], [pulse], { confirm: jest.fn().mockResolvedValue(false) });
    await act(async () => {
      await declined.result.current.askRemove(pulse);
    });
    expect(declined.run).not.toHaveBeenCalled();
    expect(declined.readingUndo.removedLocally).not.toHaveBeenCalled();

    const { result, run, confirm, readingUndo } = setup([todayVisit], [pulse]);
    await act(async () => {
      await result.current.askRemove(pulse);
    });
    expect(confirm).toHaveBeenCalledWith(
      'Remove this pulse reading?',
      'It will be marked as entered in error and leave the chart. You can undo this for 20 minutes once the phone has sent it.',
      'Remove',
    );
    expect(run.mock.calls[0][0][0].params[0]).toBe('entered_in_error');
    // Q108: the removal waits for its upload, then the chart offers the undo.
    expect(readingUndo.removedLocally).toHaveBeenCalledWith(
      'o1',
      PATIENT,
      // Q12: the month by name in English too
      `the pulse reading of ${clinicalDate(NOW)}`,
    );
  });

  it('offers no reading undo when the local write failed', async () => {
    const { result, readingUndo, notify } = setup([todayVisit], [pulse], {
      run: jest.fn().mockRejectedValue(new Error('disk full')),
    });
    await act(async () => {
      await result.current.askRemove(pulse);
    });
    expect(notify).toHaveBeenCalledWith("Couldn't remove the reading", expect.stringMatching(/disk full/));
    expect(readingUndo.removedLocally).not.toHaveBeenCalled();
  });

  it('reports a failed local write in the sheet', async () => {
    const { result } = setup([todayVisit], [], { run: jest.fn().mockRejectedValue(new Error('disk full')) });
    act(() => result.current.startAdd(null));
    act(() => result.current.setDraft({ ...result.current.form.draft, heart_rate: { value: '80', unit: '/min' } }));
    await act(async () => {
      await result.current.submitForm();
    });
    expect(result.current.form.error).toBe("Couldn't save on this phone: disk full");
    expect(result.current.form.visible).toBe(true);
  });
});
