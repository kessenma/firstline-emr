// apps/mobile/src/config/__tests__/transportRule.test.ts
// The native half of the rule in src/utils/encryptedTransport.ts: a release build connects
// over https only, a development build may also use plain http on the local network.
//
// iOS: the Release configuration reads ios/FajrEMR/Info.plist, which has no local-network
// exception; the Debug configuration reads Info.Debug.plist, which is the same file plus
// NSAllowsLocalNetworking. Android: the release build type sets the manifest's
// usesCleartextTraffic placeholder to false.
import fs from 'fs';
import path from 'path';

const MOBILE = path.join(__dirname, '..', '..', '..');
const read = (...parts: string[]) => fs.readFileSync(path.join(MOBILE, ...parts), 'utf8');

const releasePlist = read('ios', 'FajrEMR', 'Info.plist');
const debugPlist = read('ios', 'FajrEMR', 'Info.Debug.plist');
const LOCAL_NETWORKING = /\n\t\t<key>NSAllowsLocalNetworking<\/key>\n\t\t<true\/>/;

/** The value element after a key in the ATS dictionary, e.g. "<false/>". */
function atsValue(plist: string, key: string): string | null {
  const ats = /<key>NSAppTransportSecurity<\/key>\s*<dict>([\s\S]*?)<\/dict>/.exec(plist)?.[1] ?? '';
  return new RegExp(`<key>${key}</key>\\s*(<[^>]+>)`).exec(ats)?.[1] ?? null;
}

/** The build settings block of the app target's configuration with this name. */
function appTargetSettings(pbxproj: string, name: 'Debug' | 'Release'): string {
  const blocks = pbxproj.split(/\n\t\t[0-9A-F]{24} \/\* (?:Debug|Release) \*\/ = \{/).slice(1);
  const block = blocks.find(
    (b) => b.includes('PRODUCT_BUNDLE_IDENTIFIER') && b.includes(`name = ${name};`),
  );
  if (!block) throw new Error(`no ${name} configuration for the app target`);
  return block;
}

describe('iOS: plain http on the local network in Debug only', () => {
  const pbxproj = read('ios', 'FajrEMR.xcodeproj', 'project.pbxproj');

  test('Release reads Info.plist, Debug reads Info.Debug.plist', () => {
    expect(appTargetSettings(pbxproj, 'Release')).toContain('INFOPLIST_FILE = FajrEMR/Info.plist;');
    expect(appTargetSettings(pbxproj, 'Debug')).toContain('INFOPLIST_FILE = FajrEMR/Info.Debug.plist;');
  });

  test('Info.plist (Release) allows no plain http', () => {
    expect(atsValue(releasePlist, 'NSAllowsArbitraryLoads')).toBe('<false/>');
    expect(atsValue(releasePlist, 'NSAllowsLocalNetworking')).toBeNull();
    expect(releasePlist).not.toMatch(/NSExceptionDomains|NSAllowsArbitraryLoadsInWebContent/);
  });

  test('Info.Debug.plist allows plain http on the local network only', () => {
    expect(atsValue(debugPlist, 'NSAllowsArbitraryLoads')).toBe('<false/>');
    expect(atsValue(debugPlist, 'NSAllowsLocalNetworking')).toBe('<true/>');
  });

  test('the two files differ by that one key and nothing else', () => {
    expect(debugPlist.replace(LOCAL_NETWORKING, '')).toBe(releasePlist);
  });
});

describe('Android: no cleartext traffic in release builds', () => {
  const gradle = read('android', 'app', 'build.gradle');
  const manifest = read('android', 'app', 'src', 'main', 'AndroidManifest.xml');

  test('the manifest takes the flag from the build placeholder', () => {
    expect(manifest).toContain('android:usesCleartextTraffic="${usesCleartextTraffic}"');
  });

  test('the release build type sets the placeholder to false', () => {
    const buildTypes = gradle.slice(gradle.indexOf('\n    buildTypes {'));
    const release = /\n        release \{([\s\S]*?)\n        \}/.exec(buildTypes)?.[1] ?? '';
    expect(release).toMatch(/manifestPlaceholders\["usesCleartextTraffic"\] = "false"/);
  });
});
