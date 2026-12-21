// Screen protection is held by chart, message and media screens and released when the last
// one closes, on Android and iOS; the organisation's "block screenshots" setting turns it
// off and on again while screens hold it.

function load(os: 'android' | 'ios' | 'web', withModule = true) {
  jest.resetModules();
  const setSecure = jest.fn();
  jest.doMock('react-native', () => ({
    Platform: { OS: os },
    NativeModules: withModule ? { SecureScreen: { setSecure } } : {},
  }));
  const mod = require('../secureScreen') as typeof import('../secureScreen');
  return { ...mod, setSecure };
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
