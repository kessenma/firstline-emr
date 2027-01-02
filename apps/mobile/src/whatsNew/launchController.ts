// src/whatsNew/launchController.ts
//
// Runs the launch sheet's rule (rules.ts launchStep) at the right moments
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W4):
//
//   Home comes to the front  → after a short pause (a notice tap may still open a chart, a sheet
//                              of Home's own may still open) ask launchStep; "wait" → ask again
//                              while Home stays in front, or the next time it is shown.
//   the DEBUG row            → ask at once with forced: true, once the Settings sheet has left.
//
// Whatever launchStep decides is stored, so a launch asks once. Everything it reads or does comes
// in as a dependency, so tests drive it with fake timers and stand-ins.

import { serializeSeen, type WhatsNewLine } from '@firstline/shared/whatsNew';
import { launchStep, type LaunchScreen } from './rules';
import type { WhatsNewSignals } from './signals';

export interface LaunchContext {
  stored: string | null;
  isFreshInstall: boolean;
  isDemo: boolean;
  openLines: readonly WhatsNewLine[];
}

type Timer = ReturnType<typeof setTimeout>;

export interface LaunchDeps {
  signals: { read(): WhatsNewSignals; subscribe(listener: () => void): () => void };
  /** What is on the screen now, besides Home (the controller knows Home from the signals). */
  screen(): Omit<LaunchScreen, 'homeShown'>;
  context(): LaunchContext;
  store(text: string): void;
  open(): void;
  setTimer?(fn: () => void, ms: number): Timer;
  clearTimer?(timer: Timer): void;
}

export const LAUNCH_TIMING = {
  /** Home in front this long before the first look. */
  homeDelayMs: 1200,
  /** Ask again this often while Home stays in front and something is over it. */
  retryMs: 1500,
  /** The DEBUG row: the Settings sheet's closing animation. */
  forcedDelayMs: 500,
  forcedRetryMs: 300,
  /** The DEBUG row gives up after this long (a sheet that never closes). */
  forcedGiveUpMs: 8000,
};

/** Starts listening; returns the stop function. */
export function startLaunchController(deps: LaunchDeps, timing = LAUNCH_TIMING): () => void {
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((t) => clearTimeout(t));
  let decided = false;
  let stopped = false;
  let homeTimer: Timer | null = null;
  let forcedTimer: Timer | null = null;
  let handledForced = deps.signals.read().forcedCount;
  let elapsedForced = 0;

  const cancelHome = () => {
    if (homeTimer) clearTimer(homeTimer);
    homeTimer = null;
  };

  const decide = (trigger: 'home' | 'forced'): boolean => {
    const signals = deps.signals.read();
    const step = launchStep({
      trigger,
      screen: { ...deps.screen(), homeShown: signals.homeInFront },
      ...deps.context(),
    });
    if (step.kind === 'wait') return false;
    deps.store(serializeSeen(step.seen));
    if (step.show) deps.open();
    return true;
  };

  const homeCheck = () => {
    homeTimer = null;
    if (stopped || decided) return;
    if (decide('home')) {
      decided = true;
      return;
    }
    if (deps.signals.read().homeInFront) homeTimer = setTimer(homeCheck, timing.retryMs);
  };

  const forcedCheck = () => {
    forcedTimer = null;
    if (stopped) return;
    if (decide('forced')) return;
    elapsedForced += timing.forcedRetryMs;
    if (elapsedForced < timing.forcedGiveUpMs) forcedTimer = setTimer(forcedCheck, timing.forcedRetryMs);
  };

  const onSignal = () => {
    if (stopped) return;
    const signals = deps.signals.read();
    if (signals.forcedCount > handledForced) {
      handledForced = signals.forcedCount;
      if (forcedTimer) clearTimer(forcedTimer);
      elapsedForced = 0;
      forcedTimer = setTimer(forcedCheck, timing.forcedDelayMs);
    }
    if (decided) return;
    if (!signals.homeInFront) {
      cancelHome();
      return;
    }
    if (!homeTimer) homeTimer = setTimer(homeCheck, timing.homeDelayMs);
  };

  const unsubscribe = deps.signals.subscribe(onSignal);
  onSignal();
  return () => {
    stopped = true;
    unsubscribe();
    cancelHome();
    if (forcedTimer) clearTimer(forcedTimer);
    forcedTimer = null;
  };
}
