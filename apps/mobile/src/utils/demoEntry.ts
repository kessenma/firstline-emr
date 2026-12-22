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
import type { DemoInfo, DemoRole } from '@firstline/shared/demo';
import { hasEntryChoices } from './demoWizard';

export const DEMO_DOCTOR_ROLE: DemoRole = 'doctor';

export const DEMO_DOCTOR_ENTRY_LABEL = 'Enter as a clinician';

/** The one line under the button: what this entry lets a visitor try on the phone. */
export const DEMO_DOCTOR_ENTRY_NOTE =
  'A clinician, not an admin. Chart a made-up case in the anesthesia record.';

/**
 * True when the demo panel shows "Enter as a clinician": the server offers the role, and it is
 * not already what the plain "Enter the demo" button comes in as (the first role listed).
 */
export function offersDoctorEntry(demo: Pick<DemoInfo, 'roles'> | null | undefined): boolean {
  const roles = demo?.roles ?? [];
  return roles.includes(DEMO_DOCTOR_ROLE) && roles[0] !== DEMO_DOCTOR_ROLE;
}

/**
 * What "Continue" on a demo's confirm card leads to. A demo whose profile lists what its
 * entry may ask (`demo.entry`) opens the sign-in screen's demo panel, where the questions are;
 * a demo from before that goes straight in as its default, as it always did.
 */
export function demoStartAfterContinue(demo: Pick<DemoInfo, 'entry'> | null | undefined): 'panel' | 'enter' {
  return hasEntryChoices(demo?.entry) ? 'panel' : 'enter';
}
