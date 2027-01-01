// Notices of the surgery module ask the seam (docs/features/org-modules/README.md, D12): with
// surgery on they open My cases or the Theatre list as before; with it off they open the
// "switched off" screen. The profile parser keeps the server's `modules` for the seam.
import { modulesOn } from '@firstline/shared/modules';
import { openTarget, type OpenTargetDeps } from '../notifications/openTarget';
import { targetActionText, targetFor, type TargetContext } from '../notifications/target';
import { parseOrgProfile } from '../orgProfile';

const before: TargetContext = { isAdmin: false, serverBase: 'https://clinic.example.org' };
const on: TargetContext = { ...before, modules: modulesOn({ modules: ['surgery'] }) };
const off: TargetContext = { ...before, modules: modulesOn({ modules: [] }) };

const notices = [
  { type: 'case_list', kind: 'asked', missionId: 'm-1', day: '2026-12-30' },
  { type: 'case_list', kind: 'put_on', day: '2026-12-30' },
  { type: 'alert', redirectTo: '/my-cases' },
  { type: 'alert', redirectTo: '/my-cases', kind: 'no_list_tomorrow', missionId: 'm-2' },
];

describe('case-list notices and the surgery module', () => {
  it('without modules in the context (the defaults) and with surgery on: as before', () => {
    const targets = notices.map((n) => targetFor(n, before));
    expect(targets).toEqual([
      { screen: 'TheatreList', params: { missionId: 'm-1', day: '2026-12-30' } },
      { screen: 'MyCases', params: { day: '2026-12-30' } },
      { screen: 'MyCases', params: {} },
      { screen: 'TheatreList', params: { missionId: 'm-2' } },
    ]);
    expect(notices.map((n) => targetFor(n, on))).toEqual(targets);
    expect(targets.map((t) => targetActionText(t))).toEqual([
      'Open the Theatre list',
      'Open My cases',
      'Open My cases',
      'Open the Theatre list',
    ]);
  });

  it('with surgery off: the switched-off screen, and no "Open" line on the card', () => {
    for (const n of notices) {
      const t = targetFor(n, off);
      expect(t).toEqual({ screen: 'ModuleOff', params: { module: 'surgery' } });
      expect(targetActionText(t)).toBeNull();
    }
  });

  it('other notices do not change with surgery off', () => {
    const chart = { type: 'alert', patientId: 'p-1' };
    expect(targetFor(chart, off)).toEqual(targetFor(chart, before));
  });

  it('the switched-off screen opens in the Patients stack, remembering the notice', () => {
    const calls: unknown[][] = [];
    const deps: OpenTargetDeps = { navigate: (...a) => void calls.push(a), openWeb: () => undefined, now: () => 1 };
    openTarget({ screen: 'ModuleOff', params: { module: 'surgery' } }, deps);
    expect(calls).toEqual([['Dashboard', { screen: 'ModuleOff', params: { module: 'surgery', fromNotification: true }, initial: false }]]);
  });
});

describe('the profile parser keeps modules', () => {
  it('a list of keys stays; anything else in it is dropped', () => {
    expect(parseOrgProfile({ displayName: 'Org', modules: ['surgery', 3, 'x'] })?.modules).toEqual(['surgery', 'x']);
    expect(parseOrgProfile({ displayName: 'Org', modules: [] })?.modules).toEqual([]);
  });

  it('a server from before the seam sends none: absent, which reads as the defaults', () => {
    const p = parseOrgProfile({ displayName: 'Org' });
    expect(p && 'modules' in p).toBe(false);
    expect(modulesOn(p)).toEqual(['surgery']);
    expect(parseOrgProfile({ displayName: 'Org', modules: 'surgery' })?.modules).toBeUndefined();
  });
});
