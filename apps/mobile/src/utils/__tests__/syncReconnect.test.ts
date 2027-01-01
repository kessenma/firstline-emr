import { shouldReconnectOnForeground, type ForegroundSyncState } from '../syncReconnect';

const down: ForegroundSyncState = { hasDatabase: true, connected: false, pausedByNetworkChoice: false };

describe('shouldReconnectOnForeground', () => {
  it('reconnects when the app returns to the foreground with the stream down', () => {
    expect(shouldReconnectOnForeground('background', 'active', down)).toBe(true);
    expect(shouldReconnectOnForeground('inactive', 'active', down)).toBe(true);
  });

  it('does nothing when the app is not coming to the foreground', () => {
    expect(shouldReconnectOnForeground('active', 'background', down)).toBe(false);
    expect(shouldReconnectOnForeground('active', 'inactive', down)).toBe(false);
    expect(shouldReconnectOnForeground('active', 'active', down)).toBe(false);
  });

  it('does nothing while connected', () => {
    expect(shouldReconnectOnForeground('background', 'active', { ...down, connected: true })).toBe(false);
  });

  it('does nothing without a database (signed out, or sync not started yet)', () => {
    expect(shouldReconnectOnForeground('background', 'active', { ...down, hasDatabase: false })).toBe(false);
  });

  it('leaves sync paused by the Wi-Fi only choice', () => {
    expect(
      shouldReconnectOnForeground('background', 'active', { ...down, pausedByNetworkChoice: true }),
    ).toBe(false);
  });

  it('treats an unknown previous state as a return to the foreground', () => {
    expect(shouldReconnectOnForeground(undefined, 'active', down)).toBe(true);
    expect(shouldReconnectOnForeground(null, 'active', down)).toBe(true);
  });
});
