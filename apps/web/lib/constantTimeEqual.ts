// apps/web/lib/constantTimeEqual.ts
// Compare a provided secret (service key, client secret) with the configured
// one in time that doesn't depend on where the two differ.
//
// Plain JavaScript (TextEncoder only, no node:crypto) so it also runs in
// proxy.ts and any Edge-runtime route.

const encoder = new TextEncoder();

/**
 * True when `provided` equals `expected`. The loop always runs over the whole
 * expected value and folds a length difference into the result, so the time
 * taken depends only on the expected value's length. An unset or empty
 * expected value matches nothing.
 */
export function constantTimeEqual(
  provided: string | null | undefined,
  expected: string | null | undefined,
): boolean {
  if (typeof expected !== 'string' || expected.length === 0) return false;
  if (typeof provided !== 'string') return false;

  const a = encoder.encode(provided);
  const b = encoder.encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) {
    diff |= (a[i] ?? 0) ^ b[i];
  }
  return diff === 0;
}
