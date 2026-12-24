// apps/mobile/src/config/__tests__/sensitiveCopies.test.ts
// Codes, links and secrets are copied through copySensitive (services/sensitiveClipboard.ts),
// and its Android half is registered with the app. Reads the source and native files.
import fs from 'fs';
import path from 'path';

const MOBILE = path.join(__dirname, '..', '..', '..');
const read = (...parts: string[]) => fs.readFileSync(path.join(MOBILE, ...parts), 'utf8');
const KOTLIN = ['android', 'app', 'src', 'main', 'java', 'com', 'fajremr'];

describe('the Android half of sensitive copies', () => {
  const module = read(...KOTLIN, 'SensitiveClipboardModule.kt');

  test('is registered, under the name the JS side looks up', () => {
    expect(read(...KOTLIN, 'MainApplication.kt')).toContain('add(SensitiveClipboardPackage())');
    expect(module).toContain('const val NAME = "SensitiveClipboard"');
    expect(read('src', 'services', 'sensitiveClipboard.ts')).toContain('.SensitiveClipboard as SensitiveClipboardNative');
  });

  test('marks the clip sensitive and clears only its own copy', () => {
    expect(module).toContain('ClipDescription.EXTRA_IS_SENSITIVE');
    expect(module).toContain('"android.content.extra.IS_SENSITIVE"');
    expect(module).toMatch(/extras\.putBoolean\(sensitiveExtra\(\), true\)/);
    expect(module).toMatch(/primaryClipDescription[\s\S]*getString\(COPY_ID_EXTRA\) != copyId/);
  });
});

describe('sensitive copies go through copySensitive', () => {
  const places: [string, string[]][] = [
    ['patient link code and its instructions', ['src', 'components', 'patient-chart', 'messaging', 'TelegramLinkCode.tsx']],
    ["reset link and the admin's temporary code", ['src', 'components', 'admin', 'sections', 'passwordReset', 'PasswordResetView.tsx']],
    ['backup codes', ['src', 'screens', 'user-profile', 'components', 'BackupCodesSection.tsx']],
  ];

  test.each(places)('%s', (_what, file) => {
    const source = read(...file);
    expect(source).toContain('copySensitive(');
    expect(source).not.toMatch(/Clipboard\.setString\(/);
  });

  test.each([
    ['two-step setup at sign-up', ['src', 'screens', 'signup', 'steps', 'TwoFactorSetupStep.tsx']],
    ['two-step setup in the profile', ['src', 'screens', 'user-profile', 'components', 'TotpManagementSheet.tsx']],
  ])('the secret key in %s', (_what, file) => {
    expect(read(...file)).toMatch(/<CopyButton textToCopy=\{manualEntryKey\}[^>]*\bsensitive\b[^>]*\/>/);
  });
});
