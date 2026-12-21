// The pure parts of two known problems fixed in package P5 (utils/anesthesia: charting.ts,
// stepsLeft.ts): whose name entries carry after a handover to a typed name, and what Now says
// when NEXT has run out. Made-up people only.
import { templateByKey, type Author } from '@firstline/shared/anesthesia';
import { checklist, event, record } from '@firstline/shared/anesthesia/testing';
import { afterHandoverLine, authorOnCase, chartingAsLine, chartingView, handoverHolder } from '../anesthesia/charting';
import { caseFromRow, type PhoneCase } from '../anesthesia/rows';
import { stepsLeft, stepsNeitherDoneNorSkipped } from '../anesthesia/stepsLeft';

const me: Author = { id: 'user-1', name: 'Dr Amira Haddad', deviceId: 'device-1' };

function phoneCase(over: Record<string, unknown> = {}): PhoneCase {
  return caseFromRow({
    id: 'case-1',
    patient_id: 'patient-1',
    staffing_mode: 'provider',
    status: 'running',
    charting_user_id: 'user-1',
    charting_user_name: 'Dr Amira Haddad',
    charting_device_id: 'device-1',
    charting_since: '2026-03-03T14:00:00.000Z',
    ...over,
  })!;
}

describe('whose name new entries carry', () => {
  const handedToTyped = phoneCase({ charting_user_id: null, charting_user_name: 'Nurse Rana Aziz' });

  test('after a handover to a typed name on this phone, the case says so in one plain line', () => {
    expect(chartingAsLine(me, handedToTyped)).toBe(
      "Nurse Rana Aziz is charting on this phone. New entries carry the name: Nurse Rana Aziz (on Dr Amira Haddad's sign-in).",
    );
    // The line names exactly what an entry is stamped with.
    expect(chartingAsLine(me, handedToTyped)).toContain(authorOnCase(me, handedToTyped).name);
  });

  test('it is read from the case alone, so a restart changes nothing', () => {
    // What the phone has after a restart: the case row and who is signed in. No memory of the tap.
    const row = { id: 'case-1', patient_id: 'patient-1', staffing_mode: 'provider', status: 'running', charting_user_id: null, charting_user_name: 'Nurse Rana Aziz', charting_device_id: 'device-1', charting_since: '2026-03-03T14:30:00.000Z' };
    const before = chartingAsLine(me, caseFromRow(row)!);
    const afterRestart = chartingAsLine({ ...me }, caseFromRow(JSON.parse(JSON.stringify(row)))!);
    expect(afterRestart).toBe(before);
    expect(afterRestart).not.toBeNull();
    // This phone is still the one charting: the line is not the "someone else is charting" bar.
    expect(chartingView(caseFromRow(row)!, me)).toMatchObject({ state: 'mine', line: null });
  });

  test('nothing to say while entries carry the signed-in account’s own name', () => {
    expect(chartingAsLine(me, phoneCase())).toBeNull();
    // The typed name is the account's own name.
    expect(chartingAsLine(me, phoneCase({ charting_user_id: null, charting_user_name: ' Dr Amira Haddad ' }))).toBeNull();
    // A typed name charting on another phone: this phone's entries would be its own account's.
    expect(chartingAsLine(me, phoneCase({ charting_user_id: null, charting_user_name: 'Nurse Rana Aziz', charting_device_id: 'device-2' }))).toBeNull();
    // Handed to another account: that person signs in; the bar for "someone else" says it.
    expect(chartingAsLine(me, phoneCase({ charting_user_id: 'user-2', charting_user_name: 'Dr Yusuf Karimi' }))).toBeNull();
    // Nobody charting yet.
    expect(chartingAsLine(me, phoneCase({ charting_user_id: null, charting_user_name: null, charting_device_id: null, charting_since: null }))).toBeNull();
  });

  test('on a signed record it speaks of late entries, since nobody is charting', () => {
    expect(chartingAsLine(me, phoneCase({ status: 'signed', charting_user_id: null, charting_user_name: 'Nurse Rana Aziz' }))).toBe(
      "Late entries from this phone carry the name: Nurse Rana Aziz (on Dr Amira Haddad's sign-in).",
    );
  });

  test('the line shown once after a handover is left out where the case says it for good', () => {
    const typed = { userId: null, name: 'Nurse Rana Aziz' };
    expect(afterHandoverLine(typed, me)).toBeNull();
    const after = handoverHolder(typed, me);
    expect(chartingAsLine(me, { status: 'running', chartingUserId: after.userId, chartingUserName: after.userName, chartingDeviceId: after.deviceId })).not.toBeNull();
    // Still said once where the case has nothing of its own to say.
    expect(afterHandoverLine({ userId: null, name: 'Dr Amira Haddad' }, me)).toBe('Dr Amira Haddad is charting now, on this phone.');
    expect(afterHandoverLine({ userId: 'user-2', name: 'Dr Yusuf Karimi' }, me)).toContain('Dr Yusuf Karimi is charting now.');
  });
});

describe('Now, when NEXT has no step to offer', () => {
  const spinal = templateByKey('spinal')!;
  // spinal: anesthesia_start, checklist_1, spinal, checklist_2, incision, tourniquet_up,
  // tourniquet_down, surgery_end, checklist_3, handover, anesthesia_end

  test('"Anesthesia end" charted out of order: it counts the steps left and names them', () => {
    const r = record({
      events: [event('anesthesia_start', '14:00'), event('spinal', '14:05'), event('anesthesia_end', '15:00')],
      checklists: [checklist('checklist_1', '14:02')],
    });
    const left = stepsLeft(spinal, r, ['tourniquet_up', 'tourniquet_down']);
    expect(left.line).toBe('5 steps of this template are neither charted nor skipped:');
    expect(left.names).toEqual(['Checklist pause 2', 'Incision', 'Surgery end', 'Checklist pause 3', 'Handover']);
    expect(stepsNeitherDoneNorSkipped(spinal, r, ['tourniquet_up', 'tourniquet_down'])).toEqual([
      'checklist_2', 'incision', 'surgery_end', 'checklist_3', 'handover',
    ]);
  });

  test('one step left reads as one', () => {
    const r = record({
      events: [event('anesthesia_start', '14:00'), event('spinal', '14:05'), event('incision', '14:12'), event('surgery_end', '14:50'), event('anesthesia_end', '15:00')],
      checklists: [checklist('checklist_1', '14:02'), checklist('checklist_2', '14:10'), checklist('checklist_3', '14:55')],
    });
    expect(stepsLeft(spinal, r, ['tourniquet_up', 'tourniquet_down'])).toEqual({
      line: '1 step of this template is neither charted nor skipped:',
      names: ['Handover'],
    });
  });

  test('the old sentence only when it is true', () => {
    const all = record({
      events: ['anesthesia_start', 'spinal', 'incision', 'tourniquet_up', 'tourniquet_down', 'surgery_end', 'handover', 'anesthesia_end'].map(
        (kind, i) => event(kind as 'incision', `14:${10 + i}`),
      ),
      checklists: [checklist('checklist_1', '14:02'), checklist('checklist_2', '14:11'), checklist('checklist_3', '14:40')],
    });
    expect(stepsLeft(spinal, all, [])).toEqual({ line: 'All steps of this template are charted.', names: [] });

    const someSkipped = record({ events: all.events.filter((e) => !e.kind.startsWith('tourniquet')), checklists: all.checklists });
    expect(stepsLeft(spinal, someSkipped, ['tourniquet_up', 'tourniquet_down'])).toEqual({
      line: 'All steps of this template are charted or skipped.',
      names: [],
    });
    // The same record without the skips: two steps are left, and it says so.
    expect(stepsLeft(spinal, someSkipped, []).names).toEqual(['Tourniquet up', 'Tourniquet down']);
  });

  test('a struck step is not charted, and a case without template steps claims nothing about them', () => {
    const r = record({
      events: [event('anesthesia_start', '14:00'), event('incision', '14:12', { status: 'entered_in_error' }), event('anesthesia_end', '15:00')],
    });
    expect(stepsLeft(spinal, r, []).names).toContain('Incision');
    expect(stepsLeft({ steps: [] }, r, [])).toEqual({ line: 'This case has no template steps.', names: [] });
  });
});
