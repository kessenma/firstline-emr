import {
  accountEntry,
  countAccounts,
  parseAccounts,
  signOutQuestion,
  withAccount,
} from '../signOutData';

describe('accounts on this phone', () => {
  it('remembers each server + user once, newest last, bounded', () => {
    let list: string[] = [];
    list = withAccount(list, accountEntry('https://a.org', 'u1'));
    list = withAccount(list, accountEntry('https://a.org', 'u2'));
    list = withAccount(list, accountEntry('https://a.org', 'u1'));
    expect(list).toEqual(['https://a.org|u2', 'https://a.org|u1']);
    for (let i = 0; i < 30; i += 1) list = withAccount(list, accountEntry('https://b.org', `x${i}`));
    expect(list).toHaveLength(20);
    expect(list[list.length - 1]).toBe('https://b.org|x29');
  });

  it('reads junk as an empty list', () => {
    expect(parseAccounts('nope')).toEqual([]);
    expect(parseAccounts('{"a":1}')).toEqual([]);
    expect(parseAccounts('["a", 3, ""]')).toEqual(['a']);
  });

  it('counts the remembered list together with the last user per server', () => {
    expect(countAccounts([], {})).toBe(0);
    expect(countAccounts([], { 'https://a.org': 'u1' })).toBe(1);
    expect(countAccounts(['https://a.org|u1'], { 'https://a.org': 'u1' })).toBe(1);
    expect(countAccounts(['https://a.org|u1'], { 'https://a.org': 'u2' })).toBe(2);
    expect(countAccounts([], { 'https://a.org': 'u1', 'https://b.org': 'u1' })).toBe(2);
  });
});

describe('the sign-out question', () => {
  it('one account: keeping the data is the suggested answer', () => {
    const q = signOutQuestion(1);
    expect(q.buttons.map((b) => b.value)).toEqual(['cancel', 'remove', 'keep']);
    expect(q.buttons.find((b) => b.preferred)?.value).toBe('keep');
    expect(q.message).toMatch(/offline/);
  });

  it('more than one account: removing the data is the suggested answer', () => {
    const q = signOutQuestion(2);
    expect(q.buttons.map((b) => b.value)).toEqual(['cancel', 'keep', 'remove']);
    expect(q.buttons.find((b) => b.preferred)?.value).toBe('remove');
    expect(q.message).toMatch(/More than one account/);
  });

  it('never offers more than three buttons (Android shows at most three)', () => {
    expect(signOutQuestion(0).buttons).toHaveLength(3);
    expect(signOutQuestion(5).buttons).toHaveLength(3);
  });
});
