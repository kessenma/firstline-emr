// apps/mobile/src/utils/demoEntry.ts
//
// Who a visitor may enter a demo as (docs/features/demo-mode-contract.md, sections 1 and 2;
// docs/features/anesthesia/contract.md, "On a demo server"). Pure.
//
// "Enter the demo" sends no role and comes in as the server's default, the admin. A server
// that lists `doctor` in `demo.roles` also offers a second entry: a Doctor account that is not
// an admin, the only kind of account the server lets chart the anesthesia record. The app
// sends the one word `doctor` and nothing else; which account that means is the server's
// decision. A server that does not list the role (every demo before 20 Dec 2026) gets no
// second button, so the app never asks for an entry the server would refuse.
//
// The two entries are offered in two places with the same words: the demo panel of the sign-in
// screen, and the "Try the demo" confirm card of the first screen (DemoStart below).
import type { DemoInfo, DemoRole } from '@firstline/shared/demo';

export const DEMO_DOCTOR_ROLE: DemoRole = 'doctor';

/** The entry that sends no role and comes in as the server's default, the admin. */
export const DEMO_ENTRY_LABEL = 'Enter the demo';

export const DEMO_DOCTOR_ENTRY_LABEL = 'Enter as a doctor';

/** The one line under the button: what this entry lets a visitor try on the phone. */
export const DEMO_DOCTOR_ENTRY_NOTE =
  'A doctor, not an admin. Chart a made-up case in the anesthesia record.';

/**
 * True when the demo panel shows "Enter as a doctor": the server offers the role, and it is
 * not already what the plain "Enter the demo" button comes in as (the first role listed).
 */
export function offersDoctorEntry(demo: Pick<DemoInfo, 'roles'> | null | undefined): boolean {
  const roles = demo?.roles ?? [];
  return roles.includes(DEMO_DOCTOR_ROLE) && roles[0] !== DEMO_DOCTOR_ROLE;
}

/**
 * What comes after choosing a demo server on the first screen. Undefined for every other server.
 * - 'enter': go straight in with no role (the server's default, the admin).
 * - 'doctor': go straight in as the doctor. Only offered when the server lists the role.
 * - 'account': show the sign-in form, for someone who has an account on the demo server.
 */
export type DemoStart = 'enter' | 'doctor' | 'account';

/**
 * What the sign-in screen does as it opens, coming from the demo's confirm card: null when it
 * enters nothing by itself, else the role it asks for (`role` absent: no role is sent).
 *
 * 'doctor' enters as the doctor only on a server that offers the role. On one that does not, it
 * enters nothing: the person asked for the doctor, so they are not let in as the admin instead.
 * The sign-in screen then shows its demo panel and they choose.
 */
export function demoEntryOnOpen(
  start: DemoStart | null | undefined,
  demo: Pick<DemoInfo, 'roles'> | null | undefined,
): { role?: DemoRole } | null {
  if (start === 'enter') return {};
  if (start === 'doctor' && offersDoctorEntry(demo)) return { role: DEMO_DOCTOR_ROLE };
  return null;
}
