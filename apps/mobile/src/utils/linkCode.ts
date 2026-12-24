// apps/mobile/src/utils/linkCode.ts
//
// The characters of a short code a person reads out or types, picked with the platform's
// cryptographic random source: `crypto.getRandomValues`, which react-native-get-random-values
// provides (index.js loads it first). Never Math.random: a code that ties a chat to a record
// must not be guessable from other codes.
//
// Each character is picked evenly. A random byte has 256 values, which most alphabets do not
// divide (21 letters: 256 = 12 x 21 + 4), so taking `byte % length` would favour the first
// letters. Bytes at or above the largest multiple of the alphabet's length are thrown away
// and drawn again.

export interface RandomSource {
  getRandomValues: (bytes: Uint8Array) => Uint8Array;
}

function platformSource(): RandomSource | undefined {
  return (globalThis as { crypto?: Partial<RandomSource> }).crypto as RandomSource | undefined;
}

/**
 * A code of `length` characters from `alphabet` (one entry per character, so letters that
 * take more than one UTF-16 unit stay whole). Throws when there is no cryptographic random
 * source, rather than fall back to a weaker one.
 */
export function randomCode(
  alphabet: readonly string[],
  length: number,
  source: RandomSource | undefined = platformSource(),
): string {
  if (alphabet.length < 2 || alphabet.length > 256) throw new Error('The alphabet needs 2 to 256 characters.');
  if (!source || typeof source.getRandomValues !== 'function') {
    throw new Error('No secure random source on this device.');
  }
  // The largest multiple of the alphabet's length that fits in a byte.
  const limit = 256 - (256 % alphabet.length);
  let code = '';
  let picked = 0;
  while (picked < length) {
    const bytes = source.getRandomValues(new Uint8Array(length - picked + 4));
    for (let i = 0; i < bytes.length && picked < length; i++) {
      if (bytes[i] >= limit) continue;
      code += alphabet[bytes[i] % alphabet.length];
      picked++;
    }
  }
  return code;
}
