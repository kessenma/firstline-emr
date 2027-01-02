// src/whatsNew/rules.ts
//
// What's new on the phone, the parts with no React and no storage
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W2 to W4, W11). The shared
// reader (@firstline/shared/whatsNew) decides which lines and which releases; this file adds
// the phone's own questions: who reads, what the launch sheet waits for, and the stamp a fresh
// install gets.

import {
  forReader,
  launchPrompt,
  markSeen,
  parseSeen,
  phoneReleases,
  type ReleaseView,
  type WhatsNew,
  type WhatsNewLine,
  type WhatsNewReader,
} from '@firstline/shared/whatsNew';

/** The phone lists phone lines only (Q6); web lines are one link away. */
export const PHONE_PLATFORMS = ['phone'] as const;

/** Admins read staff and admin lines, everyone else staff lines (W2). */
export function readerFor(user: { isAdmin?: boolean | null } | null | undefined): WhatsNewReader {
  return user?.isAdmin === true ? 'admin' : 'staff';
}

export interface PhoneWhatsNew {
  /** Shown open: `[Unreleased]` on test builds ("In testing"), then the release this app is. */
  open: ReleaseView[];
  /** Earlier releases, folded, newest first. */
  earlier: ReleaseView[];
  /** The lines of the open releases: what the launch sheet and the seen set are about. */
  openLines: WhatsNewLine[];
}

/** This reader's phone lines, split as the phone shows them (W3). No empty sections. */
export function phoneWhatsNew(
  whatsNew: WhatsNew,
  appVersion: string,
  testBuild: boolean,
  reader: WhatsNewReader,
): PhoneWhatsNew {
  const split = phoneReleases(whatsNew, appVersion, testBuild);
  const open = forReader(split.open, reader, PHONE_PLATFORMS);
  const earlier = forReader(split.earlier, reader, PHONE_PLATFORMS);
  return { open, earlier, openLines: open.flatMap((v) => v.lines) };
}

/**
 * The seen set a fresh install starts with: every phone line an admin could read, in every
 * release. Nothing is new against it, whoever signs in later and whichever build this is, so
 * the first sign-in shows no sheet even when the app was closed before signing in (the server
 * is chosen by then, and without a stamp the next start would count as an update).
 */
export function freshInstallStamp(whatsNew: WhatsNew): string[] {
  return markSeen(forReader(whatsNew.releases, 'admin', PHONE_PLATFORMS).flatMap((v) => v.lines));
}

export interface LaunchState {
  /** The stored seen set when the app started (raw text), before anything was written. */
  storedAtStart: string | null;
  /** Nothing stored and no server chosen when the app started: a new install, not an update. */
  isFreshInstall: boolean;
}

/** Reads the start of this run; a fresh install gets its stamp (`stamp` is what to store, or null). */
export function startOfRun(stored: string | null | undefined, serverChosen: boolean, whatsNew: WhatsNew): LaunchState & { stamp: string[] | null } {
  const storedAtStart = typeof stored === 'string' ? stored : null;
  const isFreshInstall = storedAtStart === null && !serverChosen;
  return { storedAtStart, isFreshInstall, stamp: isFreshInstall ? freshInstallStamp(whatsNew) : null };
}

/** What else is on the screen when the sheet would open. */
export interface LaunchScreen {
  /** Home is the screen in front (the main screens, past every gate: F8). */
  homeShown: boolean;
  /** A bottom sheet is open (any, minimized ones too). */
  sheetOpen: boolean;
  /** A staff call or a patient video call is up. */
  callOpen: boolean;
  /** The Data Preferences sheet is still to come after a first sign-in (not on a demo). */
  dataOnboardingPending: boolean;
}

export type LaunchStep =
  /** Not now: ask again when Home is shown next (or when what is over it closes). */
  | { kind: 'wait' }
  /** Store `seen`; open the sheet when `show`. */
  | { kind: 'decide'; show: boolean; seen: string[] };

export interface LaunchInput {
  /** 'forced' = the DEBUG row. */
  trigger: 'home' | 'forced';
  screen: LaunchScreen;
  /** The stored seen set now (raw text). */
  stored: string | null | undefined;
  isFreshInstall: boolean;
  isDemo: boolean;
  openLines: readonly WhatsNewLine[];
}

/**
 * The launch sheet (W4): never over a call or an open sheet, and only while Home is in front;
 * then the shared `launchPrompt` decides. Whatever it decides is stored, so it asks once.
 * The DEBUG row doesn't need Home, but still waits for sheets and calls to close.
 */
export function launchStep(input: LaunchInput): LaunchStep {
  const { screen } = input;
  const forced = input.trigger === 'forced';
  if (screen.sheetOpen || screen.callOpen) return { kind: 'wait' };
  if (!forced) {
    if (!screen.homeShown) return { kind: 'wait' };
    // Data Preferences opens by itself after a first sign-in; it goes first.
    if (screen.dataOnboardingPending && !input.isDemo) return { kind: 'wait' };
  }
  const prompt = launchPrompt({
    seen: parseSeen(input.stored ?? null),
    openLines: input.openLines,
    isFreshInstall: input.isFreshInstall,
    isDemo: input.isDemo,
    forced,
  });
  return { kind: 'decide', show: prompt.show, seen: prompt.seen };
}
