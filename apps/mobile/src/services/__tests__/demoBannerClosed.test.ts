// The demo banner's close button: closed stays closed for that visitor on this phone (also
// after a relaunch, since it is kept in storage), and is back for a new visitor.

jest.mock('../../utils/storage', () => {
  const memory: Record<string, string> = {};
  return {
    __memory: memory,
    storage: {
      getString: (key: string) => memory[key],
      set: (key: string, value: string) => {
        memory[key] = value;
      },
      remove: (key: string) => {
        delete memory[key];
      },
    },
  };
});

const memory = () => jest.requireMock('../../utils/storage').__memory as Record<string, string>;
const BASE = 'https://demo.example.org';
const OTHER = 'https://other-demo.example.org';
const A_ADMIN = 'admin-0123456789abcdef@visitor.demo.firstline.local';
const A_DOCTOR = 'doctor-0123456789abcdef@visitor.demo.firstline.local';
const B_ADMIN = 'admin-fedcba9876543210@visitor.demo.firstline.local';
const SEEDED = 'amira@demo.firstline.local';

/** A fresh copy of the module: what a relaunch reads (storage kept, memory gone). */
function relaunch(): typeof import('../demoBannerClosed') {
  let fresh: typeof import('../demoBannerClosed') | undefined;
  jest.isolateModules(() => {
    fresh = require('../demoBannerClosed');
  });
  return fresh!;
}

describe('closing the demo banner', () => {
  beforeEach(() => {
    for (const k of Object.keys(memory())) delete memory()[k];
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it("stays closed for the visitor, for both their accounts and after a relaunch", () => {
    const m = relaunch();
    expect(m.isDemoBannerClosed(BASE, A_ADMIN)).toBe(false);
    m.closeDemoBanner(BASE, A_ADMIN);
    expect(m.isDemoBannerClosed(BASE, A_ADMIN)).toBe(true);
    expect(m.isDemoBannerClosed(BASE, A_DOCTOR)).toBe(true);
    expect(memory()).toEqual({ 'demo_banner_closed:https://demo.example.org': '0123456789abcdef' });

    const after = relaunch();
    expect(after.isDemoBannerClosed(BASE, A_ADMIN)).toBe(true);
    expect(after.isDemoBannerClosed(`${BASE.toUpperCase()}/`, A_DOCTOR)).toBe(true);
  });

  it('shows again for a new visitor, and on another demo server', () => {
    const m = relaunch();
    m.closeDemoBanner(BASE, A_ADMIN);
    expect(m.isDemoBannerClosed(BASE, B_ADMIN)).toBe(false);
    expect(m.isDemoBannerClosed(OTHER, A_ADMIN)).toBe(false);
  });

  it('"Leave the demo" forgets it, so the next visitor sees the banner', () => {
    const m = relaunch();
    m.closeDemoBanner(BASE, A_ADMIN);
    m.closeDemoBanner(BASE, SEEDED);
    m.forgetDemoBannerClosed(BASE);
    expect(memory()).toEqual({});
    expect(m.isDemoBannerClosed(BASE, A_ADMIN)).toBe(false);
    expect(m.isDemoBannerClosed(BASE, SEEDED)).toBe(false);
  });

  it('an account without a mark closes it until the app is closed, and keeps nothing', () => {
    const m = relaunch();
    m.closeDemoBanner(BASE, SEEDED);
    expect(m.isDemoBannerClosed(BASE, SEEDED)).toBe(true);
    expect(m.isDemoBannerClosed(BASE, null)).toBe(false);
    expect(memory()).toEqual({});
    expect(relaunch().isDemoBannerClosed(BASE, SEEDED)).toBe(false);
  });

  it("the header's demo mark shows it again for that visitor, and only theirs", () => {
    const m = relaunch();
    m.closeDemoBanner(BASE, A_ADMIN);
    // Another visitor's reopen leaves this visitor's choice alone.
    m.reopenDemoBanner(BASE, B_ADMIN);
    expect(m.isDemoBannerClosed(BASE, A_ADMIN)).toBe(true);
    m.reopenDemoBanner(BASE, A_DOCTOR);
    expect(m.isDemoBannerClosed(BASE, A_ADMIN)).toBe(false);
    expect(memory()).toEqual({});
    expect(relaunch().isDemoBannerClosed(BASE, A_ADMIN)).toBe(false);
    // An account without a mark: back until it is closed again.
    m.closeDemoBanner(BASE, SEEDED);
    m.reopenDemoBanner(BASE, SEEDED);
    expect(m.isDemoBannerClosed(BASE, SEEDED)).toBe(false);
    // Closing again works as before.
    m.closeDemoBanner(BASE, A_ADMIN);
    expect(m.isDemoBannerClosed(BASE, A_ADMIN)).toBe(true);
  });

  it('tells its listeners, so the banner and Profile follow at once', () => {
    const m = relaunch();
    const heard = jest.fn();
    const stop = m.subscribeDemoBanner(heard);
    const before = m.demoBannerVersion();
    m.closeDemoBanner(BASE, A_ADMIN);
    m.forgetDemoBannerClosed(BASE);
    expect(heard).toHaveBeenCalledTimes(2);
    expect(m.demoBannerVersion()).toBe(before + 2);
    stop();
    m.closeDemoBanner(BASE, A_ADMIN);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
