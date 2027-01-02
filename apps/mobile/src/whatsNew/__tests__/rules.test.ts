// What's new on the phone: who reads, which releases, the fresh-install stamp and every path of
// the launch sheet (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W2 to W4,
// W11). Data: the shared fixture (jest maps the generated file to it).
import { lineKey, markSeen, parseSeen, serializeSeen, type WhatsNew } from '@firstline/shared/whatsNew';
import { whatsNew } from '../data';
import {
  freshInstallStamp,
  launchStep,
  phoneWhatsNew,
  readerFor,
  startOfRun,
  type LaunchInput,
  type LaunchScreen,
} from '../rules';

const HOME: LaunchScreen = { homeShown: true, sheetOpen: false, callOpen: false, dataOnboardingPending: false };

/** The staff reader of a 1.0.1 App Store build: the 1.1.0 release is open. */
const store101 = phoneWhatsNew(whatsNew, '1.0.1', false, 'staff');
/** The same phone on a TestFlight build: `[Unreleased]` on top. */
const testflight101 = phoneWhatsNew(whatsNew, '1.0.1', true, 'staff');

function input(overrides: Partial<LaunchInput> = {}): LaunchInput {
  return {
    trigger: 'home',
    screen: HOME,
    stored: null,
    isFreshInstall: false,
    isDemo: false,
    openLines: store101.openLines,
    ...overrides,
  };
}

const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

describe('who reads (W2) and which releases (W3)', () => {
  it('admins read admin lines, everyone else staff lines', () => {
    expect(readerFor({ isAdmin: true })).toBe('admin');
    expect(readerFor({ isAdmin: false })).toBe('staff');
    expect(readerFor(null)).toBe('staff');
  });

  it('an App Store build opens its own release, phone lines only, earlier ones folded', () => {
    expect(store101.open.map((v) => v.release.version)).toEqual(['1.1.0']);
    expect(texts(store101.openLines)).toEqual([
      "Profile shows the app's version and build.",
      'Staff screens say "clinician" where they said "doctor".',
    ]);
    expect(store101.earlier.map((v) => v.release.version)).toEqual(['1.0.0']);
  });

  it('a test build shows `[Unreleased]` on top', () => {
    expect(testflight101.open.map((v) => v.release.unreleased)).toEqual([true, false]);
    expect(texts(testflight101.open[0].lines)).toEqual(["A What's new sheet once after an update.", 'Dates in notes keep their time zone.']);
  });

  it('an admin also reads the admin phone line; web-only and IT lines never show', () => {
    const admin = phoneWhatsNew(whatsNew, '1.0.1', true, 'admin');
    expect(texts(admin.open[0].lines)).toContain('Admins see which lines are for admins (beta).');
    const all = [...admin.open, ...admin.earlier].flatMap((v) => texts(v.lines));
    expect(all).not.toContain('A What\'s new page in the side menu.');
    expect(all).not.toContain('The server reports its version in its health check.');
  });
});

describe('a fresh install (W4)', () => {
  it('is nothing stored and no server chosen; it gets a stamp every line an admin reads is in', () => {
    const start = startOfRun(undefined, false, whatsNew);
    expect(start.isFreshInstall).toBe(true);
    const stamp = start.stamp ?? [];
    const adminLines = [...phoneWhatsNew(whatsNew, '1.0.1', true, 'admin').open, ...phoneWhatsNew(whatsNew, '1.0.1', true, 'admin').earlier]
      .flatMap((v) => v.lines);
    for (const line of adminLines) expect(stamp).toContain(lineKey(line.text));
    expect(stamp).toEqual(freshInstallStamp(whatsNew));
  });

  it('a server chosen, or something stored, is not a fresh install', () => {
    expect(startOfRun(null, true, whatsNew)).toEqual({ storedAtStart: null, isFreshInstall: false, stamp: null });
    expect(startOfRun('[]', false, whatsNew).isFreshInstall).toBe(false);
  });

  it('after the stamp the first sign-in shows nothing, on any build, as staff or admin', () => {
    const stored = serializeSeen(freshInstallStamp(whatsNew));
    for (const view of [store101, testflight101, phoneWhatsNew(whatsNew, '1.0.1', true, 'admin')]) {
      const step = launchStep(input({ stored, isFreshInstall: true, openLines: view.openLines }));
      expect(step).toEqual({ kind: 'decide', show: false, seen: markSeen(view.openLines) });
    }
  });

  it('without the stamp (nothing stored) it still shows nothing', () => {
    expect(launchStep(input({ stored: null, isFreshInstall: true }))).toMatchObject({ kind: 'decide', show: false });
  });
});

describe('an update (W4, W11)', () => {
  it('from a build without this feature (nothing stored, a server set): the sheet shows once', () => {
    const first = launchStep(input({ stored: null }));
    expect(first).toEqual({ kind: 'decide', show: true, seen: markSeen(store101.openLines) });
    // Stored, then the app is started again: nothing new.
    const again = launchStep(input({ stored: serializeSeen(first.kind === 'decide' ? first.seen : []) }));
    expect(again).toMatchObject({ kind: 'decide', show: false });
  });

  it('with an older seen set: the sheet shows for the new lines', () => {
    const older = serializeSeen(markSeen(phoneWhatsNew(whatsNew, '1.0.0', false, 'staff').openLines));
    expect(launchStep(input({ stored: older }))).toMatchObject({ kind: 'decide', show: true });
  });

  it('a damaged stored value counts as read nothing, never as a fresh install', () => {
    expect(parseSeen('not json')).toEqual([]);
    expect(launchStep(input({ stored: 'not json', isFreshInstall: false }))).toMatchObject({ kind: 'decide', show: true });
  });

  it('a release with no phone lines for this person: stored quietly, no sheet', () => {
    const webOnly: WhatsNew = {
      about: '',
      language: 'en',
      releases: [
        {
          version: '2.0.0',
          date: '2027-01-02',
          phoneVersion: '2.0.0',
          dataShape: 1,
          unreleased: false,
          lines: [{ group: 'added', audience: 'staff', platforms: ['web'], text: 'A web thing.' }],
          upgradeNotes: [],
        },
      ],
    };
    const view = phoneWhatsNew(webOnly, '2.0.0', false, 'staff');
    expect(view.openLines).toEqual([]);
    expect(launchStep(input({ stored: '[]', openLines: view.openLines }))).toEqual({ kind: 'decide', show: false, seen: [] });
  });

  it('TestFlight: a new build with a new `[Unreleased]` line shows once, for the new line', () => {
    const readBefore = serializeSeen(markSeen(testflight101.openLines.slice(1)));
    const step = launchStep(input({ stored: readBefore, openLines: testflight101.openLines }));
    expect(step).toEqual({ kind: 'decide', show: true, seen: markSeen(testflight101.openLines) });
  });

  it('the release renames `[Unreleased]` to a version: a tester who read the lines sees no sheet', () => {
    const tester = serializeSeen(markSeen(testflight101.openLines));
    // The same sentences, now under a version the phone is.
    const released: WhatsNew = {
      ...whatsNew,
      releases: [{ ...whatsNew.releases[0], unreleased: false, version: '1.2.0', date: '2027-01-02', phoneVersion: '1.0.2' }, ...whatsNew.releases.slice(1)],
    };
    const store = phoneWhatsNew(released, '1.0.2', false, 'staff');
    expect(launchStep(input({ stored: tester, openLines: store.openLines }))).toMatchObject({ kind: 'decide', show: false });
  });
});

describe('demo, gates and the DEBUG row (W4, F8)', () => {
  it('a demo never shows the sheet, but the lines are stored', () => {
    expect(launchStep(input({ stored: null, isDemo: true }))).toEqual({ kind: 'decide', show: false, seen: markSeen(store101.openLines) });
  });

  it('waits while Home is not in front, a sheet is open or a call is up', () => {
    expect(launchStep(input({ screen: { ...HOME, homeShown: false } }))).toEqual({ kind: 'wait' });
    expect(launchStep(input({ screen: { ...HOME, sheetOpen: true } }))).toEqual({ kind: 'wait' });
    expect(launchStep(input({ screen: { ...HOME, callOpen: true } }))).toEqual({ kind: 'wait' });
  });

  it('Data Preferences comes first after a first sign-in; a demo has none', () => {
    expect(launchStep(input({ screen: { ...HOME, dataOnboardingPending: true } }))).toEqual({ kind: 'wait' });
    expect(launchStep(input({ screen: { ...HOME, dataOnboardingPending: true }, isDemo: true }))).toMatchObject({ kind: 'decide', show: false });
  });

  it('the DEBUG row shows the sheet whatever is stored, on a demo too, away from Home too', () => {
    const everything = serializeSeen(markSeen(store101.openLines));
    expect(launchStep(input({ trigger: 'forced', stored: everything, isDemo: true, screen: { ...HOME, homeShown: false } }))).toEqual({
      kind: 'decide',
      show: true,
      seen: markSeen(store101.openLines),
    });
  });

  it('the DEBUG row still waits for a sheet or a call to close (no sheet over a sheet)', () => {
    expect(launchStep(input({ trigger: 'forced', screen: { ...HOME, sheetOpen: true } }))).toEqual({ kind: 'wait' });
    expect(launchStep(input({ trigger: 'forced', screen: { ...HOME, callOpen: true } }))).toEqual({ kind: 'wait' });
  });
});
