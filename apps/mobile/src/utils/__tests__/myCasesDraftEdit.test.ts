import { applyDraft, draftChangeCount, emptyDraft, readDraftData, type DraftData } from '@firstline/shared/my-cases';
import {
  acceptAsk,
  addNewCase,
  addPerson,
  cancelCase,
  moveInRoom,
  nextPosition,
  removePerson,
  setCaseField,
  undoCancel,
} from '../myCases/draftEdit';

// Ids must be uuids: the server's readDraftData refuses anything else.
const C1 = '11111111-1111-4111-8111-111111111111';
const C2 = '22222222-2222-4222-8222-222222222222';
const C3 = '33333333-3333-4333-8333-333333333333';
const A1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const U1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const stamp = { by: U1, byName: 'Amira Haddad', at: '2026-12-28T17:00:00.000Z' };
const base = (): DraftData => emptyDraft('2026-12-28T16:00:00.000Z');

/** Every draft the phone builds must pass the server's own reader unchanged. */
function serverReads(d: DraftData) {
  const read = readDraftData(JSON.parse(JSON.stringify(d)));
  expect(read).toEqual({ ok: true, draft: expect.anything() });
}

describe('draft edits on the phone', () => {
  it('sets fields with stamps, without changing the input', () => {
    const d0 = base();
    const d1 = setCaseField(d0, C1, 'room', 'OR 2', stamp);
    expect(d0.cases).toEqual({});
    expect(d1.cases[C1]).toEqual({ fields: { room: 'OR 2' }, stamps: { room: stamp } });
    serverReads(d1);
  });

  it('moves a case up within its room and renumbers the room', () => {
    const room = [
      { id: C1, listPosition: 1 },
      { id: C2, listPosition: 2 },
      { id: C3, listPosition: null },
    ];
    const d = moveInRoom(base(), room, C3, 'up', stamp);
    expect(d.cases[C3]?.fields.listPosition).toBe(2);
    expect(d.cases[C2]?.fields.listPosition).toBe(3);
    expect(d.cases[C1]).toBeUndefined(); // unchanged place: no change written
    expect(moveInRoom(base(), room, C1, 'up', stamp)).toEqual(base());
    expect(nextPosition(room)).toBe(3);
    serverReads(d);
  });

  it('adds a new case for a day, which the server applies on that day', () => {
    const d = addNewCase(base(), { caseId: C1, patientId: PAT, operation: ' Hip ', day: '2026-12-29', room: 'OR 1', listPosition: 1 }, stamp);
    serverReads(d);
    const applied = applyDraft([], [], d, '2026-12-28T18:00:00.000Z');
    expect(applied.cases).toEqual([expect.objectContaining({ id: C1, operation: 'Hip', plannedOn: '2026-12-29', room: 'OR 1', listPosition: 1 })]);
  });

  it('cancels a live case with a reason, and drops a case made in the same draft', () => {
    const live = cancelCase(base(), C1, ' Did not come ', stamp);
    expect(live.cases[C1]?.cancel).toEqual({ reason: 'Did not come', stamp });
    expect(undoCancel(live, C1).cases[C1]).toBeUndefined();
    let made = addNewCase(base(), { caseId: C2, patientId: PAT, operation: 'Knee', day: '2026-12-29', room: null, listPosition: null }, stamp);
    made = addPerson(made, { assignmentId: A1, caseId: C2, role: 'surgeon', userId: U1 }, stamp);
    const gone = cancelCase(made, C2, 'No', stamp);
    expect(gone.cases).toEqual({});
    expect(gone.assignments).toEqual({});
  });

  it('adds, removes and accepts people', () => {
    const added = addPerson(base(), { assignmentId: A1, caseId: C1, role: 'anesthesia_provider', name: ' Omar (local) ' }, stamp);
    expect(added.assignments[A1]).toEqual({ op: 'add', caseId: C1, role: 'anesthesia_provider', name: 'Omar (local)', stamp });
    serverReads(added);
    // Taking off someone added in this draft just drops the add.
    expect(removePerson(added, A1, C1, stamp).assignments).toEqual({});
    // A live row gets a remove change.
    expect(removePerson(base(), A1, C1, stamp).assignments[A1]).toEqual({ op: 'remove', caseId: C1, stamp });
    expect(acceptAsk(base(), A1, C1, stamp).assignments[A1]).toEqual({ op: 'accept', caseId: C1, stamp });
  });

  it('counts changes with the shared counter (what the Publish bar shows)', () => {
    let d = setCaseField(base(), C1, 'room', 'OR 2', stamp);
    d = addPerson(d, { assignmentId: A1, caseId: C1, role: 'nurse', name: 'Huda' }, stamp);
    expect(draftChangeCount(d)).toBe(2);
  });
});
