// apps/mobile/src/i18n/__tests__/formatCalls.test.ts
//
// The format guard on the phone (docs/features/languages README D21; Kyle, Q2: "I just want
// to setup some tests to make sure this works and doesn't break"). A date, time or number a
// screen writes itself (toLocaleDateString, Intl.DateTimeFormat, toFixed…) skips the
// person's formats. Today's places are pinned per file in formatCalls.known.json; a file that
// gains one, or a new file with one, fails here. Use clinicalDate / displayNumber instead.
import { readFileSync } from 'fs';
import { join } from 'path';

const REPO = join(__dirname, '..', '..', '..', '..', '..');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { countFormatCalls, compareFormatCalls } = require(join(REPO, 'packages/shared/i18n-tools/formatCalls.cjs'));

describe('phone: dates and numbers on screens go through the helpers', () => {
  const known = JSON.parse(readFileSync(join(__dirname, 'formatCalls.known.json'), 'utf8')) as Record<string, number>;
  const now = countFormatCalls(REPO, 'mobile') as Record<string, number>;
  const { grew, fell } = compareFormatCalls(known, now) as { grew: string[]; fell: string[] };

  it('no file writes more of them itself than it did', () => {
    expect(grew).toEqual([]);
  });

  it("the pins are not above today's counts (run cli.cjs format-calls --write after a fix)", () => {
    expect(fell).toEqual([]);
  });

  it('the vitals and visit screens are clear', () => {
    for (const file of Object.keys(now)) {
      expect(file).not.toMatch(/visits\/(Vital|Visit)/);
    }
  });
});
