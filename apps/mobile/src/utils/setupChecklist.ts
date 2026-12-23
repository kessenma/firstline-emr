// apps/mobile/src/utils/setupChecklist.ts
// Wording and step buttons for the admin "Getting your server ready" checklist,
// kept the same as the web one
// (apps/web/components/adminDashboard/setup-checklist/SetupChecklistView.tsx).
import type { SetupChecklist, SetupStep } from '@firstline/shared/admin';
import { plural, t } from '@firstline/shared/i18n';

/** Web admin section ids that have a section in the app's admin screen. */
export const APP_SECTION_FOR: Record<string, string> = {
  'staff-bot': 'staffBot',
  'create-user': 'createUser',
  'database-backups': 'databaseBackup',
};

export type StepDestination =
  | { type: 'section'; id: string }
  | { type: 'url'; url: string; inBrowser: true };

/**
 * Where a step's button goes: an admin section in the app when there is one,
 * otherwise the same place on the web (the server's admin dashboard or page, or the docs).
 */
export function stepDestination(step: SetupStep, baseUrl: string): StepDestination {
  const base = baseUrl.replace(/\/+$/, '');
  const t = step.target;
  if (t.kind === 'section') {
    const id = APP_SECTION_FOR[t.section];
    if (id) return { type: 'section', id };
    return { type: 'url', url: `${base}/admin`, inBrowser: true };
  }
  if (t.kind === 'page') return { type: 'url', url: `${base}${t.href}`, inBrowser: true };
  return { type: 'url', url: t.href, inBrowser: true };
}

export function progressText(c: Pick<SetupChecklist, 'doneCount' | 'total'>): string {
  return `${c.doneCount} of ${c.total} done. Steps tick themselves when Firstline can see they're done.`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

/** "Ticked by Ada L on 12 Dec 2026." for manual steps that are done. */
export function tickedText(step: SetupStep): string | null {
  if (!step.manual || !step.done || !step.doneAt) return null;
  return `Ticked${step.doneByName ? ` by ${step.doneByName}` : ''} on ${formatDate(step.doneAt)}.`;
}

export function finishedToggleText(showDone: boolean, doneCount: number): string {
  if (showDone) return t('Hide finished steps');
  return plural(doneCount, { one: 'Show # finished step', other: 'Show # finished steps' });
}

export function showAgainText(c: Pick<SetupChecklist, 'complete' | 'doneCount' | 'total'>): string {
  return c.complete
    ? `Show the setup checklist again (all ${c.total} done)`
    : `Show the setup checklist again (${c.doneCount} of ${c.total} done)`;
}
