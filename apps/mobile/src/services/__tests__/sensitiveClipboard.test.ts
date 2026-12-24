// apps/mobile/src/services/__tests__/sensitiveClipboard.test.ts
// Sensitive copies: marked on Android through the native module, and taken off the clipboard
// after a minute where the platform allows it.
import { AppState, NativeModules, Platform } from 'react-native';

jest.mock('@react-native-clipboard/clipboard', () => {
  const state = { text: '' };
  return {
    __esModule: true,
    __state: state,
    default: {
      setString: jest.fn((t: string) => {
        state.text = t;
      }),
      getString: jest.fn(async () => state.text),
    },
  };
});

import { copySensitive, resetSensitiveClipboardForTests } from '../sensitiveClipboard';

const clipboardMock = jest.requireMock('@react-native-clipboard/clipboard') as {
  __state: { text: string };
  default: { setString: jest.Mock; getString: jest.Mock };
};
const library = clipboardMock.default;
const originalOS = Platform.OS;
let appStateListener: ((s: string) => void) | null = null;
let currentState = 'active';

function setOS(os: typeof Platform.OS) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
}

/** The Android module: remembers the copy id it wrote, clears only that copy. */
function installNative() {
  const native = {
    held: null as string | null,
    copy: jest.fn(async (text: string, id: string) => {
      clipboardMock.__state.text = text;
      native.held = id;
      return true;
    }),
    clearIfStill: jest.fn(async (id: string) => {
      if (native.held !== id) return false;
      clipboardMock.__state.text = '';
      native.held = null;
      return true;
    }),
  };
  (NativeModules as Record<string, unknown>).SensitiveClipboard = native;
  return native;
}

async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

beforeEach(() => {
  jest.useFakeTimers();
  resetSensitiveClipboardForTests();
  clipboardMock.__state.text = '';
  library.setString.mockClear();
  library.getString.mockClear();
  currentState = 'active';
  Object.defineProperty(AppState, 'currentState', { configurable: true, get: () => currentState });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (s: string) => void) => {
    appStateListener = fn;
    return { remove: () => undefined };
  }) as never);
});

afterEach(() => {
  delete (NativeModules as Record<string, unknown>).SensitiveClipboard;
  setOS(originalOS);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function goTo(state: string) {
  currentState = state;
  appStateListener?.(state);
}

describe('Android', () => {
  beforeEach(() => setOS('android'));

  test('the copy goes through the module (marked sensitive), not the plain library', async () => {
    const native = installNative();
    copySensitive('LINK42');
    await flush();
    expect(native.copy).toHaveBeenCalledWith('LINK42', expect.any(String));
    expect(library.setString).not.toHaveBeenCalled();
  });

  test('after a minute the module clears it if it is still that copy', async () => {
    const native = installNative();
    copySensitive('LINK42');
    await flush();
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(native.clearIfStill).toHaveBeenCalledWith(native.copy.mock.calls[0][1]);
    expect(clipboardMock.__state.text).toBe('');
  });

  test('pasted elsewhere: cleared when the app is back in front after the minute', async () => {
    const native = installNative();
    copySensitive('LINK42');
    await flush();
    goTo('background');
    jest.advanceTimersByTime(120_000);
    await flush();
    expect(native.clearIfStill).not.toHaveBeenCalled();
    goTo('active');
    jest.advanceTimersByTime(500);
    await flush();
    expect(native.clearIfStill).toHaveBeenCalledTimes(1);
    expect(clipboardMock.__state.text).toBe('');
  });

  test('a newer copy elsewhere is left alone (the module checks the copy id)', async () => {
    const native = installNative();
    copySensitive('LINK42');
    await flush();
    native.held = 'someone else';
    clipboardMock.__state.text = 'their text';
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(clipboardMock.__state.text).toBe('their text');
  });

  test('if the module fails, the text is still copied', async () => {
    const native = installNative();
    native.copy.mockRejectedValueOnce(new Error('no clipboard'));
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    copySensitive('LINK42');
    await flush();
    expect(library.setString).toHaveBeenCalledWith('LINK42');
  });
});

describe('iOS', () => {
  beforeEach(() => setOS('ios'));

  test('copied with the library and cleared after a minute when the app stayed in front', async () => {
    copySensitive('RESET-LINK');
    expect(library.setString).toHaveBeenCalledWith('RESET-LINK');
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(clipboardMock.__state.text).toBe('');
  });

  test('another copy made in the app meanwhile is not cleared', async () => {
    copySensitive('RESET-LINK');
    clipboardMock.__state.text = 'something else';
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(clipboardMock.__state.text).toBe('something else');
  });

  test('after a visit to another app the clipboard is not read or cleared', async () => {
    copySensitive('RESET-LINK');
    goTo('background');
    goTo('active');
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(library.getString).not.toHaveBeenCalled();
    expect(clipboardMock.__state.text).toBe('RESET-LINK');
  });
});
