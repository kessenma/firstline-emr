// Ratchet guards for the design system (plan D7, docs/features/design-system/README.md).
//
// Each pattern below is counted across the repo; designRatchets.allow.json holds today's count
// as a ceiling. The test fails when a count rises (new code took the old way) and tells you to
// lower the ceiling when it falls, so the numbers only go down. A sweep lowers the numbers in
// the same commit.
//
// Pure file reads, no git. Tests, __tests__ folders and *.generated.* files are not counted.
// Print the current counts: RATCHET_PRINT=1 bun test src/theme/designRatchets.test.ts
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'fs';
import { join, relative, resolve } from 'path';

const repo = resolve(import.meta.dir, '../../../..');
const allowPath = join(import.meta.dir, 'designRatchets.allow.json');
const allow: Record<string, number> = JSON.parse(readFileSync(allowPath, 'utf8'));

const SKIP_DIRS = new Set([
  'node_modules',
  '.next',
  '.turbo',
  'out',
  'dist',
  'build',
  'coverage',
  'tmp',
  'public',
  '__tests__',
  '__mocks__',
  '__fixtures__',
]);
const CODE = /\.(ts|tsx|js|jsx)$/;
const SKIP_FILE = /\.(test|spec)\.[jt]sx?$|\.generated\./;

function files(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) out.push(...files(join(dir, entry.name)));
    } else if (CODE.test(entry.name) && !SKIP_FILE.test(entry.name)) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

interface Ratchet {
  id: string;
  what: string;
  dir: string;
  pattern: RegExp;
  instead: string;
  /** Count only the matches this returns true for (default: every match). */
  keep?: (match: string) => boolean;
}

// A Tailwind size step, arbitrary size or weight class (with any variant prefix), not a role.
const SIZE_OR_WEIGHT_CLASS =
  /(?:^|[\s"'`{])(?:[\w-]+:)*(?:text-(?:xs|sm|base|lg|xl|[2-9]xl|\[[^\]]+\])|font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black))(?=[\s"'`}]|$)/;

const ratchets: Ratchet[] = [
  {
    id: 'mobile-fontSize-literal',
    what: 'literal fontSize numbers in apps/mobile/src',
    dir: 'apps/mobile/src',
    pattern: /\bfontSize:\s*-?\d/g,
    instead: 'typeStyles roles / ui/Text (apps/mobile/src/theme/typography.ts)',
  },
  {
    id: 'mobile-fontWeight-literal',
    what: "literal fontWeight values ('600', 600, 'bold') in apps/mobile/src",
    dir: 'apps/mobile/src',
    pattern: /\bfontWeight:\s*(?:\d|['"`](?:\d{3}|bold|normal)['"`])/g,
    instead: 'typeStyles roles / ui/Text (apps/mobile/src/theme/typography.ts)',
  },
  {
    id: 'mobile-lineHeight-literal',
    what: 'literal lineHeight numbers in apps/mobile/src',
    dir: 'apps/mobile/src',
    pattern: /\blineHeight:\s*\d/g,
    instead: 'whole-point pairs from typeScale / typeRoles (@firstline/shared/theme)',
  },
  {
    id: 'mobile-fontFamily-literal',
    what: 'font family names as string literals in apps/mobile/src',
    dir: 'apps/mobile/src',
    pattern:
      /\bfontFamily:\s*['"`]|['"`](?:Menlo|Menlo-Regular|Courier|Courier New|CourierNewPSMT|monospace|serif|sans-serif|System|SF Mono|Helvetica|Arial|Roboto|Inter[\w-]*)['"`]/g,
    instead: "typeStyles.code or fontForWeight('mono', weight) (apps/mobile/src/theme/typography.ts)",
  },
  {
    id: 'mobile-hex-colour',
    what: 'hex colour literals in apps/mobile/src',
    dir: 'apps/mobile/src',
    pattern: /['"`]#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})['"`]/g,
    instead: 'colors.* from useTheme() (values in packages/shared/src/theme/semantic.ts)',
  },
  {
    // Phase 7: the default UI is greyscale; navy, teal, cello and eastern blue are for org
    // presets, role chips and the logo only.
    id: 'mobile-brand-palette',
    what: 'palette.navy / teal / cello / easternBlue in apps/mobile/src',
    dir: 'apps/mobile/src',
    pattern: /\bpalette\.(?:navy|teal|cello|easternBlue)\b/g,
    instead: 'theme roles (colors.primary, colors.secondary, colors.text...) or signInGround',
  },
  {
    id: 'web-brand-colour-class',
    what: 'teal / navy / cello / eastern-blue colour classes in apps/web',
    dir: 'apps/web',
    pattern: /\b(?:bg|text|border|ring|from|to|via|fill|stroke|outline|divide|shadow)-(?:teal|navy|cello|eastern-blue)-\d{2,3}\b/g,
    instead: 'bg-primary, bg-muted, text-success... (the greyscale theme from semantic.ts)',
  },
  {
    id: 'web-arbitrary-text-size',
    what: 'arbitrary text sizes text-[Npx] / text-[Nrem] in apps/web',
    dir: 'apps/web',
    pattern: /\btext-\[\d+(?:\.\d+)?(?:px|rem)\]/g,
    instead: 'a text role class (text-body, text-caption...) or a Tailwind step',
  },
  {
    id: 'web-raw-button',
    what: 'raw <button> elements in apps/web',
    dir: 'apps/web',
    pattern: /<button\b/g,
    instead: '<Button> from components/ui/button (or IconButton/Tab/Chip from the buttons phase)',
  },
  {
    id: 'web-font-aleo-figtree',
    what: 'font-aleo / font-figtree classes in apps/web',
    dir: 'apps/web',
    pattern: /\bfont-(?:aleo|figtree)\b/g,
    instead: 'the UI face (Inter) from the fonts phase',
  },
  {
    id: 'web-inline-fontSize',
    what: 'style={{ fontSize ... }} in apps/web',
    dir: 'apps/web',
    pattern: /style=\{\{[^}]*\bfontSize\b/g,
    instead: 'a text role class',
  },
  {
    id: 'web-cardtitle-size-override',
    what: '<CardTitle className> that changes the size or weight in apps/web',
    dir: 'apps/web',
    pattern: /<CardTitle\b[^>]*?className=(?:"[^"]*"|\{[^}]*\})/g,
    keep: (match) => SIZE_OR_WEIGHT_CLASS.test(match.slice(match.indexOf('className='))),
    instead: 'the cardTitle default, or a role class (text-section-title...) when the card is a section',
  },
];

function count(r: Ratchet): { total: number; perFile: [string, number][] } {
  const perFile: [string, number][] = [];
  let total = 0;
  for (const file of files(join(repo, r.dir))) {
    const matches = readFileSync(file, 'utf8').match(r.pattern) || [];
    const n = r.keep ? matches.filter(r.keep).length : matches.length;
    if (n) {
      perFile.push([relative(repo, file), n]);
      total += n;
    }
  }
  perFile.sort((a, b) => b[1] - a[1]);
  return { total, perFile };
}

describe('design-system ratchets (counts may only go down)', () => {
  const counts = Object.fromEntries(ratchets.map((r) => [r.id, count(r)]));

  if (process.env.RATCHET_PRINT) {
    console.log(JSON.stringify(Object.fromEntries(ratchets.map((r) => [r.id, counts[r.id].total])), null, 2));
  }

  test('every ratchet has a ceiling and every ceiling a ratchet', () => {
    expect(Object.keys(allow).sort()).toEqual(ratchets.map((r) => r.id).sort());
  });

  test.each(ratchets.map((r) => [r.id, r] as const))('%s', (_id, r) => {
    const { total, perFile } = counts[r.id];
    const ceiling = allow[r.id];
    if (total > ceiling) {
      console.error(
        `${r.what}: ${total}, ceiling ${ceiling}. New code should use ${r.instead}.\n` +
          `Most in: ${perFile.slice(0, 5).map(([f, n]) => `${f} (${n})`).join(', ')}`,
      );
    }
    if (total < ceiling) {
      console.error(
        `${r.what}: ${total}, below the ceiling ${ceiling}. Lower "${r.id}" to ${total} in ` +
          `${relative(repo, allowPath)} in this commit, so the number can't creep back up.`,
      );
    }
    expect(total).toBe(ceiling);
  });
});
