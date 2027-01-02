// The screen stays on while someone dictates: the first holder turns it on, the last one to
// let go turns it off, the background always turns it off (and it comes back in front if still
// held), and without the native module nothing breaks.
export {};

function load(os: 'android' | 'ios' | 'web', withModule = true) {
  jest.resetModules();
  const setActive = jest.fn();
  const appState: Array<(state: string) => void> = [];
  jest.doMock('react-native', () => ({
    Platform: { OS: os },
    NativeModules: withModule ? { KeepAwake: { setActive } } : {},
    AppState: {
      addEventListener: (_event: string, fn: (state: string) => void) => {
        appState.push(fn);
        return { remove: () => {} };
      },
    },
  }));
  const mod = require('../keepAwake') as typeof import('../keepAwake');
  const goTo = (state: string) => appState.forEach((fn) => fn(state));
  return { ...mod, setActive, goTo, appState };
}

let log: jest.SpyInstance;
beforeEach(() => {
  log = jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  log.mockRestore();
  jest.dontMock('react-native');
});

describe('keepAwake', () => {
  it.each(['android', 'ios'] as const)(
    '%s: on for the first holder, off after the last',
    (os) => {
      const { holdKeepAwake, keepAwakeHolds, setActive } = load(os);
      const releaseSheet = holdKeepAwake();
      const releaseField = holdKeepAwake();
      expect(setActive).toHaveBeenCalledTimes(1);
      expect(setActive).toHaveBeenLastCalledWith(true);

      releaseField();
      releaseField(); // twice is harmless
      expect(keepAwakeHolds()).toBe(1);
      expect(setActive).toHaveBeenCalledTimes(1);

      releaseSheet();
      expect(keepAwakeHolds()).toBe(0);
      expect(setActive).toHaveBeenCalledTimes(2);
      expect(setActive).toHaveBeenLastCalledWith(false);
    },
  );

  it('the background turns it off; back in front it returns while still held', () => {
    const { holdKeepAwake, setActive, goTo, appState } = load('ios');
    const release = holdKeepAwake();
    holdKeepAwake()(); // a second holder does not add a second AppState listener
    expect(appState).toHaveLength(1);

    goTo('inactive'); // control centre, a system prompt: stays on
    expect(setActive).toHaveBeenLastCalledWith(true);
    expect(setActive).toHaveBeenCalledTimes(1);

    goTo('background');
    expect(setActive).toHaveBeenLastCalledWith(false);
    goTo('active');
    expect(setActive).toHaveBeenLastCalledWith(true);

    goTo('background');
    release();
    goTo('active');
    expect(setActive).toHaveBeenLastCalledWith(false);
    expect(setActive).toHaveBeenCalledTimes(4);
  });

  it('without the native module (old build, jest) or on another platform it is a no-op', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    for (const [os, withModule] of [['ios', false], ['android', false], ['web', true]] as const) {
      const { holdKeepAwake, keepAwakeHolds, setActive } = load(os, withModule);
      const release = holdKeepAwake();
      expect(keepAwakeHolds()).toBe(1);
      release();
      expect(keepAwakeHolds()).toBe(0);
      expect(setActive).not.toHaveBeenCalled();
    }
    warn.mockRestore();
  });

  it('says once in the log whether the native module loaded (missing is a warning)', () => {
    const { holdKeepAwake } = load('ios');
    holdKeepAwake()();
    holdKeepAwake()();
    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith('[keepAwake]'));
    expect(lines).toEqual(['[keepAwake] native module loaded']);

    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const old = load('android', false);
    old.holdKeepAwake()();
    old.holdKeepAwake()();
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([
      '[keepAwake] native module missing: the screen may lock while dictating',
    ]);
    warn.mockRestore();
  });

  it('keepAwakeWanted: held and in front', () => {
    const { keepAwakeWanted } = load('ios');
    expect(keepAwakeWanted(1, true)).toBe(true);
    expect(keepAwakeWanted(0, true)).toBe(false);
    expect(keepAwakeWanted(2, false)).toBe(false);
  });
});
