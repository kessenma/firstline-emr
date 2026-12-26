// Shared fonts (plan Phase 2): the app copies, the next/font calls and the generated stacks
// agree with packages/shared/assets/fonts/font-roles.json.
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { brotliDecompressSync } from 'zlib';
import { fontAssetsDir, planFontSync, repoRoot } from '../../scripts/fontSync';
import { appFontStack, fontCssPaths, fontThemeCss } from './fontCss';
import { filesForApp, fontApps, fontRoles, rolesForApp } from './fontRoles';

describe('font files', () => {
  test('every role names a font file and a licence that exist', () => {
    for (const spec of Object.values(fontRoles.roles)) {
      expect(existsSync(join(fontAssetsDir, spec.file))).toBe(true);
      expect(readFileSync(join(fontAssetsDir, spec.license), 'utf8')).toContain('SIL Open Font License');
    }
  });

  test('app copies are hash-equal to the shared files and no stray font is left', () => {
    const plan = planFontSync();
    const problems = [
      ...plan.copy.map((c) => `differs or missing: ${c.app}/${c.file}`),
      ...plan.remove.map((r) => `stray: ${r.app}/${r.file}`),
    ];
    if (problems.length) console.error(`${problems.join('\n')}\nRun: pnpm --filter @firstline/shared sync:fonts`);
    expect(problems).toEqual([]);
  });

  test("Inter keeps the letter variants the apps turn on (cv05, cv08) and tnum", () => {
    const tables = woff2Tables(readFileSync(join(fontAssetsDir, fontRoles.roles.sans.file)));
    for (const tag of ['cv05', 'cv08', 'tnum', 'zero']) expect(tables.includes(Buffer.from(tag))).toBe(true);
  });
});

/** Each `localFont({ ... })` call in an app's app/fonts/index.ts: file, variable, preload. */
function nextFontCalls(app: string) {
  const src = readFileSync(join(repoRoot, fontRoles.appFolders[app as 'web'], 'index.ts'), 'utf8');
  return src
    .split('localFont({')
    .slice(1)
    .map((block) => ({
      file: /src:\s*'\.\/([^']+)'/.exec(block)?.[1],
      variable: /variable:\s*'([^']+)'/.exec(block)?.[1],
      preload: !/preload:\s*false/.test(block),
      unicodeRange: /prop:\s*'unicode-range',\s*value:\s*'([^']+)'/.exec(block)?.[1],
    }));
}

describe.each(fontApps)('%s app', (app) => {
  test('app/fonts/index.ts loads exactly its roles, with their variable, preload and range', () => {
    const calls = nextFontCalls(app).sort((a, b) => String(a.file).localeCompare(String(b.file)));
    const want = rolesForApp(app)
      .map(([, spec]) => ({
        file: spec.file,
        variable: spec.cssVariable,
        preload: spec.preload,
        unicodeRange: spec.unicodeRange,
      }))
      .sort((a, b) => a.file.localeCompare(b.file));
    expect(calls).toEqual(want);
    for (const file of filesForApp(app)) expect(existsSync(join(repoRoot, fontRoles.appFolders[app], file))).toBe(true);
  });

  test('its global CSS imports the generated font variables', () => {
    const css = app === 'docs' ? 'apps/docs/app/global.css' : `apps/${app}/styles/globals.css`;
    const generated = fontCssPaths[app].split('/').pop();
    expect(readFileSync(join(repoRoot, css), 'utf8')).toContain(`@import './${generated}'`);
  });

  test('stacks name only variables the app sets; Arabic first, limited by unicode-range', () => {
    const vars = new Set(rolesForApp(app).map(([, spec]) => spec.cssVariable));
    for (const role of ['sans', 'mono'] as const) {
      const stack = appFontStack(app, role);
      for (const m of stack.matchAll(/var\((--[\w-]+)\)/g)) expect(vars.has(m[1])).toBe(true);
      expect(stack.startsWith('var(--font-noto-sans-arabic), ')).toBe(true);
    }
    expect(fontRoles.roles.arabic.unicodeRange).not.toMatch(/U\+00/);
  });
});

describe('generated font CSS', () => {
  test('web has no display face; site and docs do', () => {
    expect(fontThemeCss('web')).not.toContain('--font-display');
    expect(fontThemeCss('web')).not.toContain('dm-serif');
    expect(fontThemeCss('site')).toContain('--font-display: var(--font-noto-sans-arabic), var(--font-dm-serif-text)');
    expect(fontThemeCss('docs')).toContain('--font-display:');
  });

  test('UI text gets the l and I variants', () => {
    for (const app of fontApps) expect(fontThemeCss(app)).toContain('--font-sans--font-feature-settings: "cv05", "cv08";');
  });
});

// ---- WOFF2: decompress the table data (enough to look for OpenType feature tags) ----------

function woff2Tables(buf: Buffer): Buffer {
  if (buf.toString('ascii', 0, 4) !== 'wOF2') throw new Error('not a woff2 file');
  const numTables = buf.readUInt16BE(12);
  const totalCompressedSize = buf.readUInt32BE(20);
  let p = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = buf[p++];
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    throw new Error('bad UIntBase128');
  };
  for (let i = 0; i < numTables; i++) {
    const flags = buf[p++];
    if ((flags & 0x3f) === 0x3f) p += 4; // arbitrary tag
    const tagIndex = flags & 0x3f;
    const transform = (flags >> 6) & 3;
    base128(); // origLength
    // glyf/loca carry transformLength unless transform 3; other tables only when transform != 0
    const isGlyfLoca = tagIndex === 10 || tagIndex === 11;
    if ((isGlyfLoca && transform !== 3) || (!isGlyfLoca && transform !== 0)) base128();
  }
  return brotliDecompressSync(buf.subarray(p, p + totalCompressedSize));
}
