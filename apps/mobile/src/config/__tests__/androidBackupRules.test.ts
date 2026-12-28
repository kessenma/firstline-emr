// apps/mobile/src/config/__tests__/androidBackupRules.test.ts
// None of the Android app's files go into a cloud backup or a phone-to-phone transfer. The
// manifest names two rule files (Android 12 and later read dataExtractionRules, older versions
// fullBackupContent) and each excludes every place an app can keep files. No other test can
// see these native settings.
import fs from 'fs';
import path from 'path';

const ANDROID_MAIN = path.join(__dirname, '..', '..', '..', 'android', 'app', 'src', 'main');
const read = (...parts: string[]) => fs.readFileSync(path.join(ANDROID_MAIN, ...parts), 'utf8');

/** Every domain Android's backup rules know (developer.android.com, Auto Backup). */
const ALL_DOMAINS = [
  'root',
  'file',
  'database',
  'sharedpref',
  'external',
  'device_root',
  'device_file',
  'device_database',
  'device_sharedpref',
];

const withoutComments = (xml: string) => xml.replace(/<!--[\s\S]*?-->/g, '');

/** The inside of the first <tag>…</tag> in the file, or null. */
function section(xml: string, tag: string): string | null {
  const match = new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(withoutComments(xml));
  return match ? match[2] : null;
}

/** Domains a section excludes as a whole (path "."). */
function excludedWhole(body: string): string[] {
  return [...body.matchAll(/<exclude\s+domain="([a-z_]+)"\s+path="\."\s*\/>/g)].map((m) => m[1]);
}

describe('Android backups and phone-to-phone transfers', () => {
  const manifest = withoutComments(read('AndroidManifest.xml'));
  const application = /<application\b[^>]*>/.exec(manifest)?.[0] ?? '';

  test('the manifest turns cloud backup off and names both rule files', () => {
    expect(application).toContain('android:allowBackup="false"');
    expect(application).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    expect(application).toContain('android:fullBackupContent="@xml/backup_rules"');
  });

  test.each(['cloud-backup', 'device-transfer'])('Android 12 and later: %s excludes every domain', (tag) => {
    const body = section(read('res', 'xml', 'data_extraction_rules.xml'), tag);
    expect(body).not.toBeNull();
    expect(body).not.toMatch(/<include\b/);
    expect(excludedWhole(body!).sort()).toEqual([...ALL_DOMAINS].sort());
  });

  test('Android 11 and earlier: the backup rules exclude every domain', () => {
    const body = section(read('res', 'xml', 'backup_rules.xml'), 'full-backup-content');
    expect(body).not.toBeNull();
    expect(body).not.toMatch(/<include\b/);
    expect(excludedWhole(body!).sort()).toEqual([...ALL_DOMAINS].sort());
  });
});
