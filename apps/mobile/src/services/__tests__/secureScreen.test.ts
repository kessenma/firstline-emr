// Screen protection is held by chart, message and media screens and released when the last
// one closes, on Android and iOS; the organisation's "block screenshots" setting turns it
// off and on again while screens hold it.

function load(os: 'android' | 'ios' | 'web', withModule = true) {
  jest.resetModules();
  const setSecure = jest.fn();
  const showReminder = jest.fn();
  // The iOS module's screenshot event: `screenshot()` stands for the person taking one.
  const listeners: Array<() => void> = [];
  class NativeEventEmitter {
    addListener(event: string, fn: () => void) {
      if (event === 'SecureScreenScreenshot') listeners.push(fn);
      return {
        remove: () => {
          const i = listeners.indexOf(fn);
          if (i >= 0) listeners.splice(i, 1);
        },
      };
    }
  }
  jest.doMock('react-native', () => ({
    Platform: { OS: os },
    NativeModules: withModule ? { SecureScreen: { setSecure, showReminder } } : {},
    NativeEventEmitter,
  }));
  const mod = require('../secureScreen') as typeof import('../secureScreen');
  const screenshot = () => listeners.forEach(fn => fn());
  return { ...mod, setSecure, showReminder, screenshot, listeners };
}

afterEach(() => {
  jest.dontMock('react-native');
});

describe('secureScreen', () => {
  it.each(['android', 'ios'] as const)(
    '%s: sets the flag for the first holder and clears it after the last',
    os => {
      const { holdSecureScreen, secureScreenHolds, setSecure } = load(os);
      const releaseChart = holdSecureScreen();
      const releaseViewer = holdSecureScreen();
      expect(setSecure).toHaveBeenCalledTimes(1);
      expect(setSecure).toHaveBeenLastCalledWith(true);

      releaseViewer();
      releaseViewer(); // twice is harmless
      expect(secureScreenHolds()).toBe(1);
      expect(setSecure).toHaveBeenCalledTimes(1);

      releaseChart();
      expect(secureScreenHolds()).toBe(0);
      expect(setSecure).toHaveBeenLastCalledWith(false);
    },
  );

  it('the organisation switching it off lifts the protection of an open chart, and back on', () => {
    const { holdSecureScreen, setScreenshotBlocking, setSecure } = load('android');
    const release = holdSecureScreen();
    expect(setSecure).toHaveBeenLastCalledWith(true);

    setScreenshotBlocking(false);
    expect(setSecure).toHaveBeenLastCalledWith(false);
    setScreenshotBlocking(false); // no change, no call
    expect(setSecure).toHaveBeenCalledTimes(2);

    setScreenshotBlocking(true);
    expect(setSecure).toHaveBeenLastCalledWith(true);
    release();
    expect(setSecure).toHaveBeenLastCalledWith(false);
    expect(setSecure).toHaveBeenCalledTimes(4);
  });

  it('switched off: holding a screen asks for nothing', () => {
    const { holdSecureScreen, setScreenshotBlocking, setSecure } = load('ios');
    setScreenshotBlocking(false);
    holdSecureScreen()();
    expect(setSecure).not.toHaveBeenCalled();
  });

  it('an app without the native module, or another platform, does nothing', () => {
    const noModule = load('ios', false);
    expect(() => noModule.holdSecureScreen()()).not.toThrow();
    const web = load('web');
    web.holdSecureScreen()();
    expect(web.setSecure).not.toHaveBeenCalled();
  });

  it('the rule', () => {
    const { secureScreenWanted } = load('android');
    expect(secureScreenWanted(0, true)).toBe(false);
    expect(secureScreenWanted(2, true)).toBe(true);
    expect(secureScreenWanted(2, false)).toBe(false);
  });
});

describe('iOS reminder after a screenshot', () => {
  it('shows only while a protected screen is in view and the organisation blocks screenshots', () => {
    const { holdSecureScreen, setScreenshotBlocking, startScreenshotReminders, screenshot, showReminder, SCREENSHOT_REMINDER } =
      load('ios');
    const stop = startScreenshotReminders();

    screenshot(); // Profile, dashboard: nothing
    expect(showReminder).not.toHaveBeenCalled();

    const release = holdSecureScreen(); // a chart in view
    screenshot();
    expect(showReminder).toHaveBeenCalledTimes(1);
    expect(showReminder).toHaveBeenLastCalledWith(SCREENSHOT_REMINDER);

    setScreenshotBlocking(false); // the organisation allows screenshots
    screenshot();
    expect(showReminder).toHaveBeenCalledTimes(1);
    setScreenshotBlocking(true);

    release(); // the chart left view (another tab)
    screenshot();
    expect(showReminder).toHaveBeenCalledTimes(1);

    stop();
    holdSecureScreen();
    screenshot();
    expect(showReminder).toHaveBeenCalledTimes(1);
  });

  it('starts once; Android and apps without the module listen for nothing', () => {
    const ios = load('ios');
    const stop = ios.startScreenshotReminders();
    ios.startScreenshotReminders();
    expect(ios.listeners).toHaveLength(1);
    stop();
    expect(ios.listeners).toHaveLength(0);

    const android = load('android');
    android.startScreenshotReminders();
    expect(android.listeners).toHaveLength(0);

    const noModule = load('ios', false);
    expect(() => noModule.startScreenshotReminders()()).not.toThrow();
  });

  it('the wording is short and calm', () => {
    const { SCREENSHOT_REMINDER, screenshotReminderFor } = load('ios');
    expect(SCREENSHOT_REMINDER.length).toBeLessThan(110);
    expect(SCREENSHOT_REMINDER).not.toMatch(/!|warning|not allowed/i);
    expect(screenshotReminderFor('android', 1, true)).toBeNull();
    expect(screenshotReminderFor('ios', 1, true)).toBe(SCREENSHOT_REMINDER);
  });
});
