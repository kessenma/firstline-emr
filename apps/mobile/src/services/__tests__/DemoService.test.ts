// "Leave the demo": signed out, local data cleared, the first screen again.

const mockSteps: string[] = [];

jest.mock('../../config', () => ({
  getActiveBaseUrl: () => 'https://demo.example.org',
  forgetServer: jest.fn((server: string) => {
    mockSteps.push(`forget ${server}`);
  }),
}));

jest.mock('../LocalDataGuard', () => ({
  clearLocalData: jest.fn(async () => {
    mockSteps.push('clear local data');
  }),
}));

jest.mock('../demoMedia', () => ({
  clearDemoMedia: jest.fn(async () => {
    mockSteps.push('clear demo photos and voice notes');
  }),
}));

jest.mock('../demoBannerClosed', () => ({
  forgetDemoBannerClosed: jest.fn((server: string) => {
    mockSteps.push(`show the banner again on ${server}`);
  }),
}));

jest.mock('../demoVisitor', () => ({
  letDemoVisitorGo: jest.fn(async (server: string) => {
    mockSteps.push(`let the demo account go on ${server}`);
  }),
}));

import { leaveDemo, startDemoFresh } from '../DemoService';
import { clearDemoMedia } from '../demoMedia';
import { clearLocalData } from '../LocalDataGuard';
import { forgetServer } from '../../config';
import { sessionEvents } from '../sessionEvents';

describe('leaveDemo', () => {
  let unsubscribe: () => void;

  beforeEach(() => {
    mockSteps.length = 0;
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    unsubscribe = sessionEvents.onServerForgotten(() => {
      mockSteps.push('first screen');
    });
  });

  afterEach(() => {
    unsubscribe();
    jest.restoreAllMocks();
  });

  it('forgets the demo server, signs out, then clears the local data', async () => {
    const signOut = jest.fn(async () => {
      mockSteps.push('sign out');
    });

    await leaveDemo(signOut);

    expect(mockSteps).toEqual([
      'clear demo photos and voice notes',
      'let the demo account go on https://demo.example.org',
      'show the banner again on https://demo.example.org',
      'forget https://demo.example.org',
      'first screen',
      'sign out',
      'clear local data',
    ]);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('clears the photos and voice notes the visitor tried, also when signing out fails', async () => {
    await leaveDemo(async () => {
      throw new Error('disconnect failed');
    });
    expect(clearDemoMedia).toHaveBeenCalledTimes(1);
  });

  it('clears through the LocalDataGuard path, not just a sign-out', async () => {
    await leaveDemo(async () => {});
    expect(clearLocalData).toHaveBeenCalledTimes(1);
    expect(forgetServer).toHaveBeenCalledWith('https://demo.example.org');
  });

  it('still clears the data when signing out fails', async () => {
    const signOut = jest.fn(async () => {
      throw new Error('disconnect failed');
    });

    await expect(leaveDemo(signOut)).resolves.toBeUndefined();

    expect(clearLocalData).toHaveBeenCalledTimes(1);
    expect(mockSteps).toEqual([
      'clear demo photos and voice notes',
      'let the demo account go on https://demo.example.org',
      'show the banner again on https://demo.example.org',
      'forget https://demo.example.org',
      'first screen',
      'clear local data',
    ]);
  });

  it("lets the visitor's own demo account go before anything else is forgotten", async () => {
    await leaveDemo(async () => {});
    const { letDemoVisitorGo } = jest.requireMock('../demoVisitor');
    expect(letDemoVisitorGo).toHaveBeenCalledWith('https://demo.example.org');
    expect(mockSteps.indexOf('let the demo account go on https://demo.example.org')).toBeLessThan(
      mockSteps.indexOf('forget https://demo.example.org'),
    );
  });

  it('does not throw when clearing fails', async () => {
    (clearLocalData as jest.Mock).mockRejectedValueOnce(new Error('database busy'));
    await expect(leaveDemo(async () => {})).resolves.toBeUndefined();
  });
});

// "Start fresh" on the demo's entry: the same call as "Leave the demo", for somebody who is
// not signed in and is about to enter this demo again.
describe('startDemoFresh', () => {
  beforeEach(() => {
    mockSteps.length = 0;
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lets the account go with the leave call, then clears what it left on the phone', async () => {
    await startDemoFresh('https://demo.example.org');
    expect(mockSteps).toEqual([
      'clear demo photos and voice notes',
      'let the demo account go on https://demo.example.org',
      'clear local data',
    ]);
  });

  it('keeps the demo server and signs nobody out: the visitor is about to enter it', async () => {
    const forgotten = jest.fn();
    const unsubscribe = sessionEvents.onServerForgotten(forgotten);
    const signedOut = jest.fn();
    const unsubscribeSignedOut = sessionEvents.onSignedOut(signedOut);
    await startDemoFresh('https://demo.example.org');
    expect(forgetServer).not.toHaveBeenCalled();
    expect(forgotten).not.toHaveBeenCalled();
    expect(signedOut).not.toHaveBeenCalled();
    unsubscribe();
    unsubscribeSignedOut();
  });

  it('does not throw when clearing fails', async () => {
    (clearLocalData as jest.Mock).mockRejectedValueOnce(new Error('database busy'));
    await expect(startDemoFresh('https://demo.example.org')).resolves.toBeUndefined();
    expect(clearDemoMedia).toHaveBeenCalledTimes(1);
  });
});
