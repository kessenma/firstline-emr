// apps/mobile/src/utils/setupChecklist.ts
// Wording and step buttons for the admin "Getting your server ready" checklist,
// kept the same as the web one
// (apps/web/components/adminDashboard/setup-checklist/SetupChecklistView.tsx).
import { ADMIN_SECTIONS, type SetupChecklist, type SetupStep } from '@firstline/shared/admin';
import { plural, t } from '@firstline/shared/i18n';

/**
 * Web admin section ids that have a section in the app's admin screen, from the shared
 * list (`onPhone: 'section'`).
 */
export const APP_SECTION_FOR: Readonly<Record<string, string>> = Object.fromEntries(
  ADMIN_SECTIONS.filter(s => s.onPhone === 'section').map(s => [s.id, s.appId]),
);

export type StepDestination =
  | { type: 'section'; id: string }
  | { type: 'url'; url: string; inBrowser: true };

/** The server's web admin at one section (opened in the browser, not an API call). */
export function webAdminSectionUrl(baseUrl: string, section: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  const adminPage = `${base}/admin`;
  return `${adminPage}?section=${encodeURIComponent(section)}`;
}

/**
 * Where a step's button goes: an admin section in the app when there is one,
 * otherwise the same place on the web (that section of the server's admin dashboard, its
 * page, or the docs). Organization Profile and Server Setup open in the app since admin
 * parity M6c (the shared list marks them `onPhone: 'section'`).
 */
export function stepDestination(step: SetupStep, baseUrl: string): StepDestination {
  const base = baseUrl.replace(/\/+$/, '');
  const t = step.target;
  if (t.kind === 'section') {
    const id = Object.prototype.hasOwnProperty.call(APP_SECTION_FOR, t.section)
      ? APP_SECTION_FOR[t.section]
      : undefined;
    if (id) return { type: 'section', id };
    return { type: 'url', url: webAdminSectionUrl(base, t.section), inBrowser: true };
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
