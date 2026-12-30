// The phone's Missions Management form (admin parity M3): calendar dates for the pickers,
// files picked before a mission exists, and the group chat button.
import {
  MAX_ATTACHMENT_BYTES,
  NOT_IN_GROUP_CHAT,
  attachmentProblem,
  calendarDateText,
  calendarDay,
  createdMessage,
  dateChangeLines,
  dateFromCalendarText,
  dateRangeProblem,
  groupChatAction,
  uploadStagedFiles,
  type StagedFile,
} from '../missionForm';

describe('calendar dates', () => {
  it("writes the picker's local day as the routes take it", () => {
    expect(calendarDateText(new Date(2026, 2, 1))).toBe('2026-03-01');
    expect(calendarDateText(new Date(2027, 11, 31, 23, 59))).toBe('2027-12-31');
  });

  it('reads a stored date as its own day, with no time-zone shift', () => {
    const synced = dateFromCalendarText('2026-03-01 00:00:00Z');
    expect(synced && [synced.getFullYear(), synced.getMonth(), synced.getDate()]).toEqual([2026, 2, 1]);
    expect(dateFromCalendarText('2026-03-01T00:00:00.000Z')?.getDate()).toBe(1);
    expect(dateFromCalendarText('2026-02-30')).toBeNull();
    expect(dateFromCalendarText('')).toBeNull();
    expect(dateFromCalendarText(null)).toBeNull();
    expect(calendarDay('2026-03-01 00:00:00Z')).toBe('2026-03-01');
    expect(calendarDay(undefined)).toBe('');
  });

  it('round-trips through the picker', () => {
    for (const day of ['2026-01-01', '2026-06-30', '2028-02-29']) {
      expect(calendarDateText(dateFromCalendarText(day)!)).toBe(day);
    }
  });

  it('lists date changes for the confirm, so a change of dates alone is saved', () => {
    const original = { startDate: '2026-03-01 00:00:00Z', endDate: null };
    expect(dateChangeLines(original, { startDate: '2026-03-01', endDate: '' })).toEqual([]);
    expect(dateChangeLines(original, { startDate: '2026-03-02', endDate: '2026-03-10' })).toEqual([
      'Change start date to 2026-03-02',
      'Change end date to 2026-03-10',
    ]);
    expect(dateChangeLines(original, { startDate: '' })).toEqual(['Remove start date']);
    expect(dateChangeLines(original, {})).toEqual([]);
  });

  it('refuses an end before the start', () => {
    expect(dateRangeProblem('2026-03-10', '2026-03-01')).toMatch(/before the start/);
    expect(dateRangeProblem('2026-03-01', '2026-03-01')).toBeNull();
    expect(dateRangeProblem('', '2026-03-01')).toBeNull();
  });
});

describe('files picked before the mission exists', () => {
  const file = (name: string, type = 'application/pdf', size: number | null = 1000): StagedFile => ({
    uri: `file:///tmp/${name}`,
    name,
    type,
    size,
  });

  it('takes what the attachment route takes', () => {
    expect(attachmentProblem(file('a.pdf'))).toBeNull();
    expect(attachmentProblem(file('a.jpg', 'image/jpeg'))).toBeNull();
    expect(attachmentProblem(file('a.png', 'image/png', null))).toBeNull();
    expect(attachmentProblem(file('a.heic', 'image/heic'))).toMatch(/PDF, PNG and JPG/);
    expect(attachmentProblem(file('big.pdf', 'application/pdf', MAX_ATTACHMENT_BYTES + 1))).toMatch(/10 MB/);
  });

  it('uploads one after the other and keeps going past a failure', async () => {
    const order: string[] = [];
    const result = await uploadStagedFiles([file('a.pdf'), file('b.pdf'), file('c.pdf')], async (f) => {
      order.push(f.name);
      if (f.name === 'b.pdf') throw new Error('File size too large. Maximum size is 10MB.');
    });
    expect(order).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
    expect(result).toEqual({
      uploaded: 2,
      failed: [{ name: 'b.pdf', message: 'File size too large. Maximum size is 10MB.' }],
    });
  });

  it('says what happened', () => {
    expect(createdMessage(null)).toBe('Mission created successfully');
    expect(createdMessage({ uploaded: 1, failed: [] })).toBe('Mission created with 1 attachment.');
    expect(createdMessage({ uploaded: 2, failed: [] })).toBe('Mission created with 2 attachments.');
    const partly = createdMessage({ uploaded: 1, failed: [{ name: 'b.pdf', message: 'Upload failed' }] });
    expect(partly).toMatch(/^Mission created\. 1 of 2 files could not be attached/);
    expect(partly).toContain('• b.pdf: Upload failed');
  });
});

describe('groupChatAction', () => {
  it("opens the chat only when it is one of this admin's chats", () => {
    const mine = new Set(['t1']);
    expect(groupChatAction(null, mine)).toBe('none');
    expect(groupChatAction('t1', mine)).toBe('open');
    expect(groupChatAction('t2', mine)).toBe('not-member');
    expect(NOT_IN_GROUP_CHAT).toMatch(/not in this mission's group chat/);
  });
});
