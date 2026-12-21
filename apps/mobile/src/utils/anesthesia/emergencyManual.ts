// apps/mobile/src/utils/anesthesia/emergencyManual.ts
// The Stanford Emergency Manual, offered offline as Stanford's own PDF (plan D19): what the app
// says about it, and the facts of the one file it ships. Pure.
//
// The manual is not ours. Its licence (CC BY-NC-ND 4.0) lets it be shared unchanged, with
// credit, for non-commercial use, and that sets what this file may hold:
//   - the credit the manual's own "Publication Details" page asks for, word for word;
//   - the facts of the file (where it came from, when, its size and SHA-256), so a changed
//     file is noticed (a test compares them with the file in src/assets/stanford-emergency-manual);
//   - nothing of the manual's content: no list of its events, no steps, no doses, no index of
//     its text. The reader finds their way with the PDF's own contents page and links.

/** The words on the button, the same wherever the manual is offered. */
export const EMERGENCY_MANUAL_LABEL = 'Emergency manual';

export const EMERGENCY_MANUAL = {
  /** The manual's title, as Stanford's citation writes it. */
  title: 'Emergency Manual: Cognitive aids for perioperative crises',
  /** Whose it is. */
  program: 'Stanford Anesthesia Cognitive Aid Program',
  /** The edition on the cover of this file ("V4.4 2022"; Stanford's download page lists it as V4.4, 2021). */
  edition: 'V4.4',
  licenceName: 'CC BY-NC-ND 4.0',
  licenceFullName: 'Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International',
  licenceUrl: 'https://creativecommons.org/licenses/by-nc-nd/4.0/',
  siteLabel: 'emergencymanual.stanford.edu',
  siteUrl: 'https://emergencymanual.stanford.edu/',
  /**
   * "Citation", copied from the manual's Publication Details page (page 58 of the file) and
   * from Stanford's download page, which word it the same way. Not to be reworded.
   */
  citation:
    'Stanford Anesthesia Cognitive Aid Program,* Emergency Manual: Cognitive aids for perioperative crises, Version 4, 2021. See http://emergencymanual.stanford.edu for latest version. Creative Commons BY-NC-ND (https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode). *Goldhaber-Fiebert SN, Austin N, Sultan E, Burian BK, Burden A, Howard SK, Gaba DM, Harrison TK.',
} as const;

/** The one file the app ships, exactly as Stanford publishes it. */
export const EMERGENCY_MANUAL_FILE = {
  name: 'SEM_interactive.pdf',
  /** Where it was downloaded from (linked from the English download page of Stanford's site). */
  source: 'http://web.stanford.edu/dept/anesthesia/em/SEM_interactive.pdf',
  downloadedOn: '2026-12-21',
  bytes: 5098827,
  sha256: 'e997e631d933e8a0df6d81208448409675004aed26e7ee4a70dabc74828aa2e1',
} as const;

/** The short credit that stays above the pages for as long as the manual is open. */
export const EMERGENCY_MANUAL_CREDIT = `${EMERGENCY_MANUAL.title}, ${EMERGENCY_MANUAL.edition}. ${EMERGENCY_MANUAL.program}.`;

/** The licence and the site, on the line under the credit. */
export const EMERGENCY_MANUAL_LICENCE_LINE = `Licence: ${EMERGENCY_MANUAL.licenceName}. ${EMERGENCY_MANUAL.siteLabel}`;

/** Whose manual this is and what it is not, said once above the pages. */
export const EMERGENCY_MANUAL_NOT_OURS =
  "Stanford's manual, unchanged. It is not part of Firstline's anesthesia record or of its Beta review.";

/** The "Credits and licence" panel inside the viewer. */
export const EMERGENCY_MANUAL_CREDITS = {
  open: 'Credits',
  title: 'Credits and licence',
  citationLabel: 'Stanford asks that the manual is cited as:',
  licence: `Licence: ${EMERGENCY_MANUAL.licenceFullName} (${EMERGENCY_MANUAL.licenceName}). Non-commercial use only.`,
  copy: "This copy is Stanford's interactive PDF as Stanford publishes it, downloaded on 21 Dec 2026. Nothing in it was changed.",
  noEndorsement: `Stanford does not endorse Firstline. The latest version of the manual is on Stanford's site, ${EMERGENCY_MANUAL.siteLabel}.`,
  openLicence: 'Open the licence',
  openSite: "Open Stanford's site",
  linksNote: 'Both open in the browser and need a connection. The manual itself does not.',
  back: 'Back to the manual',
} as const;

/** Said in place of the pages when the file cannot be opened on this phone. */
export const EMERGENCY_MANUAL_UNAVAILABLE = `The manual couldn't be opened on this phone. With a connection, Stanford's site has it: ${EMERGENCY_MANUAL.siteLabel}.`;

/** "Page 3 of 60", from what the PDF itself reports. Empty until the file is open. */
export function manualPageLine(page: number, pages: number): string {
  if (!Number.isFinite(pages) || pages < 1) return '';
  const shown = Math.min(Math.max(1, Math.round(page) || 1), pages);
  return `Page ${shown} of ${pages}`;
}

/** The page to open on: the remembered one when it is a real page number, else the first. */
export function manualStartPage(remembered: number | null | undefined): number {
  return typeof remembered === 'number' && Number.isInteger(remembered) && remembered >= 1 ? remembered : 1;
}

/**
 * A link inside the PDF that leads outside it (Stanford's site, the licence): only web
 * addresses are handed to the browser. Links from one page of the manual to another never
 * reach this; the viewer follows them itself.
 */
export function isWebLink(url: unknown): url is string {
  return typeof url === 'string' && /^https?:\/\/\S+$/i.test(url);
}
