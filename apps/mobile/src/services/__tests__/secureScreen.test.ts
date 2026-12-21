// Android screen protection is held by chart, message and media screens and released when
// the last one closes; iOS does nothing.

function load(os: 'android' | 'ios') {
  jest.resetModules();
  const setSecure = jest.fn();
  jest.doMock('react-native', () => ({
    Platform: { OS: os },
    NativeModules: { SecureScreen: { setSecure } },
  }));
  const mod = require('../secureScreen') as typeof import('../secureScreen');
  return { ...mod, setSecure };
}

afterEach(() => {
  jest.dontMock('react-native');
});

describe('secureScreen', () => {
  it('sets the flag for the first holder and clears it after the last', () => {
    const { holdSecureScreen, secureScreenHolds, setSecure } = load('android');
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
  });

  it('does nothing on iOS', () => {
    const { holdSecureScreen, setSecure } = load('ios');
    holdSecureScreen()();
    expect(setSecure).not.toHaveBeenCalled();
  });
});
