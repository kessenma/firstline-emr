// packages/shared/src/admin/setupChecklist.ts
//
// The admin "Getting your server ready" checklist, as the web API returns it
// (GET/POST /api/admin/{GET,POST}/setup-checklist). Shared by the web admin
// dashboard and the mobile app's admin screen.

export const MANUAL_STEPS = ['coolify-secured', 'restore-tested'] as const;
export type ManualStepKey = (typeof MANUAL_STEPS)[number];

export type SetupStepId =
  | 'org-name'
  | 'modules'
  | 'patient-bot'
  | 'staff-bot'
  | 'push'
  | 'email'
  | 'two-factor'
  | 'staff'
  | 'backup'
  | ManualStepKey;

/** Where a step's button takes the admin. Sections are web admin section ids. */
export type SetupStepTarget =
  | { kind: 'section'; section: string }
  | { kind: 'page'; href: string }
  | { kind: 'docs'; href: string };

export interface SetupStep {
  id: SetupStepId;
  title: string;
  /** One line: why it matters, or what is missing. */
  detail: string;
  done: boolean;
  /** Ticked by hand rather than detected. */
  manual: boolean;
  /** For manual steps that are done. */
  doneAt?: string;
  doneByName?: string | null;
  action: string;
  target: SetupStepTarget;
}

export interface SetupChecklist {
  steps: SetupStep[];
  doneCount: number;
  total: number;
  hidden: boolean;
  /** Every step is done. */
  complete: boolean;
  /** Shown on the dashboard: not hidden, and not finished unless brought back. */
  visible: boolean;
}

export type ChecklistAction =
  | { action: 'tick'; step: ManualStepKey }
  | { action: 'untick'; step: ManualStepKey }
  | { action: 'hide' }
  | { action: 'show' };

export function isManualStep(id: string): id is ManualStepKey {
  return (MANUAL_STEPS as readonly string[]).includes(id);
}
