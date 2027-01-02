// When the launch sheet is asked for (W4): Home in front for a moment, nothing over it, once per
// launch; the DEBUG row at once, after the Settings sheet has left. Fake timers and stand-ins for
// the screen, the store and the sheet.
import { markSeen, serializeSeen } from '@firstline/shared/whatsNew';
import { whatsNew } from '../data';
import { LAUNCH_TIMING, startLaunchController, type LaunchContext } from '../launchController';
import { phoneWhatsNew } from '../rules';
import { whatsNewSignals, _resetWhatsNewSignals } from '../signals';

const view = phoneWhatsNew(whatsNew, '1.0.1', false, 'staff');

interface Rig {
  stored: string | null;
  screen: { sheetOpen: boolean; callOpen: boolean; dataOnboardingPending: boolean };
  context: Partial<LaunchContext>;
  opened: number;
  stop: () => void;
}

function start(overrides: Partial<Pick<Rig, 'stored' | 'context'>> = {}): Rig {
  const rig: Rig = {
    stored: overrides.stored ?? null,
    screen: { sheetOpen: false, callOpen: false, dataOnboardingPending: false },
    context: overrides.context ?? {},
    opened: 0,
    stop: () => undefined,
  };
  rig.stop = startLaunchController({
    signals: whatsNewSignals,
    screen: () => rig.screen,
    context: () => ({ stored: rig.stored, isFreshInstall: false, isDemo: false, openLines: view.openLines, ...rig.context }),
    store: (text) => {
      rig.stored = text;
    },
    open: () => {
      rig.opened += 1;
    },
  });
  return rig;
}

beforeEach(() => {
  jest.useFakeTimers();
  _resetWhatsNewSignals();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('the launch sheet, after an update', () => {
  it('opens once Home has been in front for a moment, and stores the lines', () => {
    const rig = start();
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs - 1);
    expect(rig.opened).toBe(0);
    jest.advanceTimersByTime(1);
    expect(rig.opened).toBe(1);
    expect(rig.stored).toBe(serializeSeen(markSeen(view.openLines)));
    rig.stop();
  });

  it('opens only once in a run, however often Home is shown again', () => {
    const rig = start();
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs);
    whatsNewSignals.homeHidden();
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs * 3);
    expect(rig.opened).toBe(1);
    rig.stop();
  });

  it('not after the app is started again (the stored set already holds the lines)', () => {
    const first = start();
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs);
    first.stop();
    _resetWhatsNewSignals();

    const relaunch = start({ stored: first.stored });
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs * 2);
    expect(relaunch.opened).toBe(0);
    expect(relaunch.stored).toBe(first.stored);
    relaunch.stop();
  });

  it('Home shown before the host listens (Home mounts first) still counts', () => {
    whatsNewSignals.homeShown();
    const rig = start();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs);
    expect(rig.opened).toBe(1);
    rig.stop();
  });

  it('a notice tap that opens a chart right away: Home leaves before the look, nothing opens', () => {
    const rig = start();
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(300);
    whatsNewSignals.homeHidden();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs * 3);
    expect(rig.opened).toBe(0);
    expect(rig.stored).toBeNull();
    // Back on Home later: now it opens.
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs);
    expect(rig.opened).toBe(1);
    rig.stop();
  });

  it('waits while a sheet or a call is over Home, and opens once it has closed', () => {
    const rig = start();
    rig.screen.sheetOpen = true;
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs + LAUNCH_TIMING.retryMs * 2);
    expect(rig.opened).toBe(0);
    rig.screen.sheetOpen = false;
    rig.screen.callOpen = true;
    jest.advanceTimersByTime(LAUNCH_TIMING.retryMs * 2);
    expect(rig.opened).toBe(0);
    expect(rig.stored).toBeNull();
    rig.screen.callOpen = false;
    jest.advanceTimersByTime(LAUNCH_TIMING.retryMs);
    expect(rig.opened).toBe(1);
    rig.stop();
  });

  it('waits for Data Preferences after a first sign-in', () => {
    const rig = start();
    rig.screen.dataOnboardingPending = true;
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs + LAUNCH_TIMING.retryMs);
    expect(rig.opened).toBe(0);
    rig.screen.dataOnboardingPending = false;
    jest.advanceTimersByTime(LAUNCH_TIMING.retryMs);
    expect(rig.opened).toBe(1);
    rig.stop();
  });

  it('a fresh install: stored, nothing opens', () => {
    const rig = start({ context: { isFreshInstall: true } });
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs);
    expect(rig.opened).toBe(0);
    expect(rig.stored).toBe(serializeSeen(markSeen(view.openLines)));
    rig.stop();
  });

  it('a demo: stored, nothing opens', () => {
    const rig = start({ context: { isDemo: true } });
    whatsNewSignals.homeShown();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs);
    expect(rig.opened).toBe(0);
    expect(rig.stored).toBe(serializeSeen(markSeen(view.openLines)));
    rig.stop();
  });

  it('stopped (signed out): nothing more happens', () => {
    const rig = start();
    whatsNewSignals.homeShown();
    rig.stop();
    jest.advanceTimersByTime(LAUNCH_TIMING.homeDelayMs * 2);
    expect(rig.opened).toBe(0);
  });
});

describe('the DEBUG row', () => {
  it('opens the sheet whatever is stored, once Settings has left', () => {
    const rig = start({ stored: serializeSeen(markSeen(view.openLines)) });
    rig.screen.sheetOpen = true; // Settings, closing
    whatsNewSignals.force();
    jest.advanceTimersByTime(LAUNCH_TIMING.forcedDelayMs);
    expect(rig.opened).toBe(0);
    rig.screen.sheetOpen = false;
    jest.advanceTimersByTime(LAUNCH_TIMING.forcedRetryMs);
    expect(rig.opened).toBe(1);
    rig.stop();
  });

  it('works away from Home, on a demo, and after the launch sheet already showed', () => {
    const rig = start({ context: { isDemo: true } });
    whatsNewSignals.force();
    jest.advanceTimersByTime(LAUNCH_TIMING.forcedDelayMs);
    expect(rig.opened).toBe(1);
    whatsNewSignals.force();
    jest.advanceTimersByTime(LAUNCH_TIMING.forcedDelayMs);
    expect(rig.opened).toBe(2);
    rig.stop();
  });

  it('a press from before the host started is not replayed', () => {
    whatsNewSignals.force();
    const rig = start();
    jest.advanceTimersByTime(LAUNCH_TIMING.forcedGiveUpMs);
    expect(rig.opened).toBe(0);
    rig.stop();
  });

  it('gives up when a sheet never closes', () => {
    const rig = start();
    rig.screen.sheetOpen = true;
    whatsNewSignals.force();
    jest.advanceTimersByTime(LAUNCH_TIMING.forcedDelayMs + LAUNCH_TIMING.forcedGiveUpMs + 1000);
    rig.screen.sheetOpen = false;
    jest.advanceTimersByTime(LAUNCH_TIMING.forcedGiveUpMs);
    expect(rig.opened).toBe(0);
    rig.stop();
  });
});
