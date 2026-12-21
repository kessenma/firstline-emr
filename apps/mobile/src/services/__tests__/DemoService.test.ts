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

jest.mock('../demoVisitor', () => ({
  letDemoVisitorGo: jest.fn(async (server: string) => {
    mockSteps.push(`let the demo account go on ${server}`);
  }),
}));

import { leaveDemo } from '../DemoService';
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
