// Phone fonts (plan Phase 6): the static Inter / Geist Mono files, their copies in the iOS and
// Android projects, the Xcode project, UIAppFonts and fonts.generated.ts agree with
// packages/shared/assets/fonts/font-roles.json.
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { fontAssetsDir, repoRoot } from '../../scripts/fontSync';
import {
  fontsGeneratedPath,
  fontsGeneratedTs,
  nativePostScriptNames,
  patchInfoPlist,
  patchPbxproj,
  pbxId,
  planNativeFontSync,
  readFontName,
  readUIAppFonts,
  xcodeFonts,
  xcodeOptions,
} from '../../scripts/nativeFontSync';
import { fontRoles, nativeFontFiles } from './fontRoles';
import { nativeFontNames } from './fonts.generated';
import { fontFamilyTokens, nativeFontsBundled } from './typography';

const files = nativeFontFiles();
const names = files.map((f) => f.file);
const phone = fontRoles.phone;
const read = (path: string) => readFileSync(join(repoRoot, path), 'utf8');

describe('phone font files', () => {
  test('Inter 400/500/600/700 and Geist Mono 400/600, one static file per weight', () => {
    expect(names).toEqual([
      'Inter-Regular.ttf',
      'Inter-Medium.ttf',
      'Inter-SemiBold.ttf',
      'Inter-Bold.ttf',
      'GeistMono-Regular.ttf',
      'GeistMono-SemiBold.ttf',
    ]);
  });

  test('file name = PostScript name, family = the role family, no variable-font tables', () => {
    for (const f of files) {
      const buf = readFileSync(join(fontAssetsDir, f.source));
      expect(readFontName(buf, 6)).toBe(f.file.replace(/\.ttf$/, ''));
      const family = readFontName(buf, 16) ?? readFontName(buf, 1);
      expect(family).toBe(fontRoles.roles[f.role].family);
      expect(buf.includes(Buffer.from('fvar'))).toBe(false);
      expect(buf.readUInt16BE(0)).toBe(1); // TrueType outlines (0x00010000)
    }
  });

  test('each role with phone files names an OFL licence next to them', () => {
    for (const spec of Object.values(fontRoles.roles)) {
      if (!spec.native) continue;
      expect(readFileSync(join(fontAssetsDir, spec.nativeLicense!), 'utf8')).toContain('SIL Open Font License');
    }
  });
});

describe('the phone app holds exactly these files', () => {
  test('iOS and Android copies are hash-equal, no stray font, project files current', () => {
    const plan = planNativeFontSync();
    const problems = [
      ...plan.copy.map((c) => `differs or missing: ${c.platform}/${c.file}`),
      ...plan.remove.map((r) => `stray: ${r.platform}/${r.file}`),
      ...plan.write.map((w) => `out of date: ${w.path}`),
    ];
    if (problems.length) console.error(`${problems.join('\n')}\nRun: pnpm --filter @firstline/shared sync:fonts`);
    expect(problems).toEqual([]);
  });

  test('every plist lists exactly the font files in UIAppFonts', () => {
    expect(phone.plists.length).toBe(2);
    for (const plist of phone.plists) expect(readUIAppFonts(read(plist))).toEqual(names);
  });

  test('the Xcode Fonts group and the app target Resources phase list exactly the font files', () => {
    const fonts = xcodeFonts(read(phone.xcodeProject), xcodeOptions());
    expect(fonts.group).toEqual(names);
    expect(fonts.resources).toEqual(names);
    for (const name of names) expect(existsSync(join(repoRoot, phone.folders.ios, name))).toBe(true);
  });

  test('fonts.generated.ts holds the names read from the files; the tokens use it', () => {
    expect(read(fontsGeneratedPath)).toBe(fontsGeneratedTs(nativePostScriptNames()));
    expect(fontFamilyTokens.native).toBe(nativeFontNames);
  });

  test('the files ship while the app still draws the system faces (Q33)', () => {
    // The tests above hold the files in the iOS and Android builds; the switch stays off until
    // the sweeps (how to turn it on: next to nativeFontsBundled in typography.ts).
    expect(nativeFontsBundled).toBe(false);
  });
});

describe('patchPbxproj', () => {
  const current = read(phone.xcodeProject);
  const opts = xcodeOptions();
  const bare = patchPbxproj(current, [], opts);

  test('without fonts the project has no Fonts group and no font entries', () => {
    expect(bare).not.toContain('.ttf');
    expect(bare).not.toContain('/* Fonts */');
  });

  test('adding only adds lines; running it twice changes nothing; removing restores the file', () => {
    const added = patchPbxproj(bare, names, opts);
    expect(added).toBe(current);
    expect(patchPbxproj(added, names, opts)).toBe(added);
    const addedLines = added.split('\n');
    let i = 0;
    for (const line of bare.split('\n')) {
      while (i < addedLines.length && addedLines[i] !== line) i++;
      expect(i).toBeLessThan(addedLines.length);
      i++;
    }
    expect(patchPbxproj(added, [], opts)).toBe(bare);
  });

  test('a font no role names (e.g. left by hand in the group) is removed with its build file', () => {
    const withOld = patchPbxproj(bare, [...names, 'Old-Display.ttf'], opts);
    expect(withOld).toContain(pbxId('buildFile', 'Old-Display.ttf'));
    const cleaned = patchPbxproj(withOld, names, opts);
    expect(cleaned).toBe(current);
    expect(cleaned).not.toContain('Old-Display');
  });

  test('IDs are stable and 24 hex digits; the group sits under the app group at FajrEMR/Fonts', () => {
    expect(pbxId('fileRef', 'Inter-Regular.ttf')).toMatch(/^[0-9A-F]{24}$/);
    expect(pbxId('fileRef', 'Inter-Regular.ttf')).toBe(pbxId('fileRef', 'Inter-Regular.ttf'));
    expect(opts.groupPath).toBe('FajrEMR/Fonts');
    expect(current).toContain('\t\t\tpath = FajrEMR/Fonts;\n');
  });
});

describe('patchInfoPlist', () => {
  const plist = read(phone.plists[0]);
  const bare = patchInfoPlist(plist, []);

  test('adds UIAppFonts before the next key in order, once, and removes it again', () => {
    expect(bare).not.toContain('UIAppFonts');
    const added = patchInfoPlist(bare, names);
    expect(added).toBe(plist);
    expect(patchInfoPlist(added, names)).toBe(added);
    expect(added.indexOf('<key>UIAppFonts</key>')).toBeLessThan(added.indexOf('<key>UIApplicationSceneManifest</key>'));
  });

  test('replaces an older list instead of adding a second key', () => {
    const old = patchInfoPlist(bare, ['Old-Display.ttf']);
    const next = patchInfoPlist(old, names);
    expect(next.match(/UIAppFonts/g)?.length).toBe(1);
    expect(readUIAppFonts(next)).toEqual(names);
  });
});
