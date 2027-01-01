// apps/mobile/src/utils/anesthesia/charting.ts
// Who is charting a case (plan D2): one person on one device at a time. Pure.
//
// The server keeps the answer on the case (`charting_user_id`, `_name`, `_device_id`, `_since`)
// and never refuses a second writer: it records a take-over. So the phone holds back instead:
// a case someone else is charting is read-only here until this phone takes charting over, which
// is a change of those four columns that the server records as an event.
import {
  CHARTING_HANDOVER,
  CHARTING_TAKEN_OVER,
  formatClock,
  holdsCharting,
  latest,
  type Author,
  type CaseStaffRole,
  type StaffPick,
} from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import type { PhoneCase, PhoneEvent, PhoneStaff } from './rows';

export type ChartingState =
  /** This account on this phone is charting. */
  | 'mine'
  /** Nobody has charted yet (a case planned elsewhere). Opening it here starts charting. */
  | 'nobody'
  /** Someone else, or another device, is charting. Read-only here until taken over. */
  | 'other'
  /** The case is signed: nobody charts. */
  | 'signed';

export interface ChartingView {
  state: ChartingState;
  /** Who holds charting, as recorded on the case. */
  holderName: string | null;
  /** One plain line for the screen. Null when this phone is charting. */
  line: string | null;
}

type Me = Pick<Author, 'id' | 'deviceId'>;

export function chartingView(c: PhoneCase, me: Me): ChartingView {
  if (c.status === 'signed') return { state: 'signed', holderName: c.chartingUserName, line: null };
  if (c.chartingDeviceId === null && c.chartingSince === null) {
    return { state: 'nobody', holderName: null, line: t('Nobody is charting this case yet.') };
  }
  const holder = { userId: c.chartingUserId, userName: c.chartingUserName, deviceId: c.chartingDeviceId, since: c.chartingSince };
  if (me.id && holdsCharting(holder, { userId: me.id, deviceId: me.deviceId })) {
    return { state: 'mine', holderName: c.chartingUserName, line: null };
  }
  const who = c.chartingUserName?.trim() || t('Someone else');
  const time = c.chartingSince ? formatClock(c.chartingSince) : null;
  const sameDevice = c.chartingDeviceId !== null && c.chartingDeviceId === me.deviceId;
  const sameUser = !!me.id && c.chartingUserId === me.id;
  const line = sameUser
    ? time
      ? t('You are charting this case on another device since {time}.', { time })
      : t('You are charting this case on another device.')
    : sameDevice
      ? time
        ? t('{name} is charting this case since {time}.', { name: who, time })
        : t('{name} is charting this case.', { name: who })
      : time
        ? t('{name} is charting this case on another device since {time}.', { name: who, time })
        : t('{name} is charting this case on another device.', { name: who });
  return { state: 'other', holderName: who, line };
}

/** The case's charting columns when this account takes charting on this phone. */
export function takeOverHolder(me: Author): { userId: string | null; userName: string; deviceId: string } {
  return { userId: me.id, userName: me.name, deviceId: me.deviceId };
}

/**
 * The case's charting columns after a handover to `incoming`, on this phone: a person from the
 * staff directory by account, a typed name without one.
 */
export function handoverHolder(incoming: StaffPick, me: Author): { userId: string | null; userName: string; deviceId: string } {
  return { userId: incoming.userId, userName: incoming.name.trim(), deviceId: me.deviceId };
}

/**
 * Whose name goes on an entry. Normally the signed-in account. When charting was handed to a
 * person without an account (a typed name) on this phone, the entry carries that person's name
 * and says whose sign-in was used (plan, Edge cases: "The record says whose sign-in was used").
 */
export function authorOnCase(me: Author, c: Pick<PhoneCase, 'chartingUserId' | 'chartingUserName' | 'chartingDeviceId'>): Author {
  const typed = c.chartingUserName?.trim();
  if (c.chartingUserId === null && typed && c.chartingDeviceId === me.deviceId && typed !== me.name) {
    // Stored with every entry as its author: English whatever the screen reads in.
    return { ...me, name: `${typed} (on ${me.name}'s sign-in)` };
  }
  return me;
}

/**
 * Whose name new entries carry, when it is not the signed-in account's own: charting was handed
 * to a person without an account (a typed name) on this phone. One plain line for the case
 * screen, read from the case itself, so it says the same before and after the app is restarted
 * and for as long as that person charts. Null when entries carry the signed-in account's name.
 */
export function chartingAsLine(
  me: Author,
  c: Pick<PhoneCase, 'status' | 'chartingUserId' | 'chartingUserName' | 'chartingDeviceId'>,
): string | null {
  const author = authorOnCase(me, c);
  if (author.name === me.name) return null;
  // A signed record takes late entries only; nobody "is charting" it.
  if (c.status === 'signed') return t('Late entries from this phone carry the name: {name}.', { name: author.name });
  return t('{who} is charting on this phone. New entries carry the name: {name}.', { who: c.chartingUserName?.trim(), name: author.name });
}

/**
 * What the person reads once after handing over, by who the incoming person is. Null after a
 * handover to a typed name: the case then says whose name entries carry for as long as that
 * person charts (chartingAsLine), which a line shown once would only repeat.
 */
export function afterHandoverLine(incoming: StaffPick, me: Author): string | null {
  const name = incoming.name.trim();
  if (incoming.userId && incoming.userId !== me.id) {
    return t('{name} is charting now. On this phone {name} signs in to continue; on another phone {name} opens this case and takes charting over.', { name });
  }
  const after = handoverHolder(incoming, me);
  if (chartingAsLine(me, { status: 'running', chartingUserId: after.userId, chartingUserName: after.userName, chartingDeviceId: after.deviceId })) {
    return null;
  }
  return t('{name} is charting now, on this phone.', { name });
}

/**
 * The latest change of who charts that the server recorded, as it wrote it: "B took over
 * charting from A" or "A handed charting to B". Shown under the name of who is charting.
 */
export function lastChartingChange(chartingEvents: readonly PhoneEvent[]): PhoneEvent | null {
  return latest(
    chartingEvents.filter((e) => (e.kind as string) === CHARTING_TAKEN_OVER || (e.kind as string) === CHARTING_HANDOVER),
  );
}

/**
 * Which staff row a handover closes, and the role the incoming person takes over: the open row
 * of the person who charts now, when that person is the anesthesia provider (or the watcher in
 * a surgeon-led case). When the person charting holds no such row (the surgeon's account
 * started the case for someone else), charting changes hands and the staff rows stay as they are.
 */
export function staffChangeForHandover(
  c: Pick<PhoneCase, 'staffingMode' | 'chartingUserId' | 'chartingUserName'>,
  staff: readonly PhoneStaff[],
): { closeId: string | null; role: CaseStaffRole | null } {
  const role: CaseStaffRole | null =
    c.staffingMode === 'provider' ? 'anesthesia_provider' : c.staffingMode === 'surgeon_led' ? 'watcher' : null;
  if (!role) return { closeId: null, role: null };
  const open = staff.filter((s) => s.role === role && s.untilAt === null && s.status === 'final');
  const name = c.chartingUserName?.trim().toLowerCase() ?? '';
  const mine =
    open.find((s) => c.chartingUserId !== null && s.userId === c.chartingUserId) ??
    open.find((s) => name !== '' && s.name.trim().toLowerCase() === name);
  return mine ? { closeId: mine.id, role } : { closeId: null, role: null };
}
