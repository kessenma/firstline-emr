// What "Continue" on a demo's confirm card leads to: the demo panel with its questions on a
// demo whose profile lists what the entry may ask, and straight in on a demo from before that.
import { demoStartAfterContinue } from '../demoEntry';
import { parseDemoInfo } from '../orgProfile';

describe('Continue on the confirm card of a demo', () => {
  it('opens the panel when the profile has an entry the wizard can draw from', () => {
    const demo = parseDemoInfo({
      roles: ['admin', 'doctor'],
      notice: 'Demo.',
      entry: { kinds: [{ role: 'triage', label: 'Triage' }], guides: {} },
    });
    expect(demoStartAfterContinue(demo)).toBe('panel');
  });

  it('goes straight in, as before, when the server lists nothing to ask about', () => {
    expect(demoStartAfterContinue(parseDemoInfo({ roles: ['admin', 'doctor'], notice: 'Demo.' }))).toBe('enter');
    expect(demoStartAfterContinue(parseDemoInfo({ roles: ['admin'], notice: 'Demo.', entry: { kinds: [] } }))).toBe('enter');
    expect(demoStartAfterContinue({ entry: { kinds: [], guides: {} } })).toBe('enter');
    expect(demoStartAfterContinue(null)).toBe('enter');
    expect(demoStartAfterContinue(undefined)).toBe('enter');
  });
});
