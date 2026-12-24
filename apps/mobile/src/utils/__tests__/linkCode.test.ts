import { webcrypto } from 'crypto';
import { randomCode, type RandomSource } from '../linkCode';

const LATIN = [...'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'];
const ARABIC = [...'بتجدرسعفكلمنه٢٣٤٥٦٧٨٩'];

/** A source that hands out the given bytes in order, then zeros. */
function sourceOf(bytes: number[]): RandomSource & { asked: number } {
  let at = 0;
  const source = {
    asked: 0,
    getRandomValues(out: Uint8Array) {
      source.asked++;
      for (let i = 0; i < out.length; i++) out[i] = bytes[at++] ?? 0;
      return out;
    },
  };
  return source;
}

const realSource: RandomSource = { getRandomValues: (bytes) => webcrypto.getRandomValues(bytes) };

describe('randomCode', () => {
  it('makes a code of the asked length from the alphabet', () => {
    for (const alphabet of [LATIN, ARABIC]) {
      for (let n = 0; n < 50; n++) {
        const code = [...randomCode(alphabet, 6, realSource)];
        expect(code).toHaveLength(6);
        for (const letter of code) expect(alphabet).toContain(letter);
      }
    }
  });

  it('takes its bytes from the source it is given', () => {
    // 32 letters: every byte is used, byte % 32.
    expect(randomCode(LATIN, 6, sourceOf([0, 1, 2, 31, 32, 255]))).toBe('ABC9A9');
  });

  it('never uses Math.random', () => {
    const spy = jest.spyOn(Math, 'random');
    randomCode(LATIN, 6, realSource);
    randomCode(ARABIC, 6, realSource);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('throws away bytes that would favour the first letters', () => {
    // 21 letters: 252 is the largest multiple of 21 in a byte, so 252..255 are drawn again.
    const code = randomCode(ARABIC, 3, sourceOf([252, 253, 254, 255, 0, 251, 21]));
    expect([...code]).toEqual([ARABIC[0], ARABIC[20], ARABIC[0]]);
  });

  it('asks the source again when too many bytes were thrown away', () => {
    const source = sourceOf([...Array(10).fill(255), 1, 2, 3, 4, 5, 6]);
    expect([...randomCode(ARABIC, 6, source)]).toEqual([1, 2, 3, 4, 5, 6].map((i) => ARABIC[i]));
    expect(source.asked).toBeGreaterThan(1);
  });

  it('picks every letter of a 21-letter alphabet about as often', () => {
    const counts = new Map<string, number>(ARABIC.map((letter) => [letter, 0]));
    const draws = 21 * 2000;
    for (const letter of randomCode(ARABIC, draws, realSource)) counts.set(letter, (counts.get(letter) ?? 0) + 1);
    // Each letter is expected 2000 times (standard deviation about 44): far inside 1700..2300.
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(1700);
      expect(count).toBeLessThan(2300);
    }
  });

  it('uses the platform source when none is given', () => {
    const holder = globalThis as { crypto?: unknown };
    const before = Object.getOwnPropertyDescriptor(holder, 'crypto');
    const source = sourceOf([7, 7, 7, 7, 7, 7]);
    Object.defineProperty(holder, 'crypto', { value: source, configurable: true });
    try {
      expect(randomCode(LATIN, 6)).toBe('HHHHHH');
      expect(source.asked).toBe(1);
    } finally {
      if (before) Object.defineProperty(holder, 'crypto', before);
      else delete holder.crypto;
    }
  });

  it('refuses to make a code without a secure source', () => {
    const holder = globalThis as { crypto?: unknown };
    const before = Object.getOwnPropertyDescriptor(holder, 'crypto');
    Object.defineProperty(holder, 'crypto', { value: undefined, configurable: true });
    try {
      expect(() => randomCode(LATIN, 6)).toThrow('No secure random source on this device.');
    } finally {
      if (before) Object.defineProperty(holder, 'crypto', before);
      else delete holder.crypto;
    }
    expect(() => randomCode(LATIN, 6, {} as RandomSource)).toThrow('No secure random source');
  });

  it('refuses an alphabet it cannot pick from evenly', () => {
    expect(() => randomCode(['A'], 6, realSource)).toThrow('alphabet');
    expect(() => randomCode([], 6, realSource)).toThrow('alphabet');
  });
});
