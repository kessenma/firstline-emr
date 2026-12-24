import { SET_UP_AGAIN_FOUND_PHONE } from '@firstline/shared/2fa';
import { setUpAgainCard, openSheetAtOnce, loadSetUpAgain } from '../setUpAgain';

const API = 'https://clinic.example.test/api';
const BY = '2026-12-19T10:00:00.000Z';

function answer(status: number, body: unknown) {
  return (async () =>
    ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }) as Response) as unknown as typeof fetch;
}

describe('setUpAgainCard', () => {
  it('names the day while there is time', () => {
    const card = setUpAgainCard({ setUpBy: BY, overdue: false }, () => 'Sat 19');
    expect(card).toEqual({
      text: 'Set up your authenticator again by Sat 19.',
      detail: SET_UP_AGAIN_FOUND_PHONE,
      button: 'Set up now',
      overdue: false,
    });
  });

  it('asks for it now when the days are over', () => {
    const card = setUpAgainCard({ setUpBy: BY, overdue: true });
    expect(card?.overdue).toBe(true);
    expect(card?.text).toMatch(/^Set up your authenticator again to go on\./);
  });

  it('shows nothing when nothing is asked', () => {
    expect(setUpAgainCard(null)).toBeNull();
    expect(setUpAgainCard(undefined)).toBeNull();
  });
});

describe('openSheetAtOnce', () => {
  it('opens the authenticator sheet only when the days are over, once, not over another sheet', () => {
    const over = { setUpBy: BY, overdue: true };
    expect(openSheetAtOnce(over, { openedBefore: false, otherSheetShown: false })).toBe(true);
    expect(openSheetAtOnce(over, { openedBefore: true, otherSheetShown: false })).toBe(false);
    expect(openSheetAtOnce(over, { openedBefore: false, otherSheetShown: true })).toBe(false);
    expect(
      openSheetAtOnce({ setUpBy: BY, overdue: false }, { openedBefore: false, otherSheetShown: false }),
    ).toBe(false);
    expect(openSheetAtOnce(null, { openedBefore: false, otherSheetShown: false })).toBe(false);
  });
});

describe('loadSetUpAgain', () => {
  it('reads the state from the backup codes answer', async () => {
    const read = await loadSetUpAgain(API, 't', {
      fetchImpl: answer(200, { remaining: 9, createdAt: BY, setUpAgain: { setUpBy: BY, overdue: false } }),
    });
    expect(read).toEqual({ ok: true, status: { setUpBy: BY, overdue: false } });
  });

  it('nothing asked, or an older server without the field', async () => {
    expect(await loadSetUpAgain(API, 't', { fetchImpl: answer(200, { remaining: 9, createdAt: BY }) })).toEqual({
      ok: true,
      status: null,
    });
  });

  it('keeps what was shown when the read fails', async () => {
    expect(await loadSetUpAgain(API, 't', { fetchImpl: answer(500, { error: 'x' }) })).toEqual({ ok: false });
    expect(await loadSetUpAgain(API, 't', { fetchImpl: answer(404, null) })).toEqual({ ok: false });
  });
});
