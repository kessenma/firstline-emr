// src/whatsNew/launchState.ts
//
// The start of this run, read once while App.tsx loads, before any screen can choose a server
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W4): was anything stored,
// and was a server chosen? Nothing stored and no server = a fresh install, which gets its stamp
// at once (rules.ts freshInstallStamp). The seen set as it was at the start also gives the
// Profile list its "New" tags for this run: lines that arrived with this update keep the tag
// until the app is started again, also after the launch sheet showed them.

import { parseSeen, serializeSeen } from '@firstline/shared/whatsNew';
import { isServerChosen } from '../config';
import { whatsNew } from './data';
import { startOfRun, type LaunchState } from './rules';
import { readStoredSeen, writeStoredSeen } from './seenStore';

let state: (LaunchState & { seenAtStart: string[] | null }) | null = null;

/** Reads the start of this run the first time it is called; later calls answer the same. */
export function captureLaunchState(): LaunchState & { seenAtStart: string[] | null } {
  if (state) return state;
  const start = startOfRun(readStoredSeen(), isServerChosen(), whatsNew);
  if (start.stamp) writeStoredSeen(serializeSeen(start.stamp));
  state = {
    storedAtStart: start.storedAtStart,
    isFreshInstall: start.isFreshInstall,
    // A fresh install tags nothing: it is all new to them, and none of it is news.
    seenAtStart: start.stamp ?? parseSeen(start.storedAtStart),
  };
  return state;
}

/** Tests only. */
export function _forgetLaunchState(): void {
  state = null;
}
