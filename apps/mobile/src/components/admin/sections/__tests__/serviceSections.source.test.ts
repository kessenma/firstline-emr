// The phone's service sections, read as source (admin-parity M5a):
// - Analytics takes its address from the server: no fixed address in the app, and the
//   console's passphrase never comes to the phone (D8).
// - PowerSync shows no pending queue (admin-api-fixes D3: the server records none to show),
//   and the local card no longer makes up "now" and 0.
// - Media Storage no longer says its API is "not yet implemented".
// - Verify Auth runs the 2FA and Zitadel checks in the app; only the passkey test opens the
//   browser.
// - Statistics shows every specialty (no top-10 / top-8 cut).

import fs from 'fs';
import path from 'path';

const SRC = path.resolve(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');
/** The file without its comments, so the notes above the code don't count. */
const code = (rel: string) =>
  read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

const ANALYTICS = [
  'viewModels/admin/useAnalyticsViewModel.ts',
  'components/admin/sections/analytics/AnalyticsView.tsx',
];

describe('service sections on the phone', () => {
  it('analytics: no fixed address, the address comes from server links', () => {
    for (const file of ANALYTICS) expect(code(file)).not.toMatch(/https?:\/\//);
    expect(code(ANALYTICS[0])).toContain('getServerLinks');
  });

  it('analytics: the passphrase is never read or kept on the phone (D8)', () => {
    for (const file of ANALYTICS) {
      expect(code(file)).not.toMatch(/ANALYTICS_PASSPHRASE|analyticsPassphrase|passphrase\s*[:=]/i);
    }
  });

  it('analytics: the server address opens through the server-link check', () => {
    const vm = code(ANALYTICS[0]);
    expect(vm).toContain('openServerLinkOrSay');
    expect(vm).not.toContain('Linking.openURL');
  });

  it('powersync: no pending queue, and no made-up sync time or count', () => {
    const files = [
      'components/admin/sections/powerSyncService/PowerSyncServiceView.tsx',
      'viewModels/admin/usePowerSyncViewModel.ts',
    ];
    for (const file of files) {
      const text = code(file);
      expect(text).not.toMatch(/pending-queue|pendingQueue|PendingQueue/);
      expect(text).not.toMatch(/lastSyncTime:\s*new Date\(\)/);
      expect(text).not.toMatch(/pendingChanges:\s*0\b/);
    }
  });

  it('powersync: the tabs are the web ones, without a pending tab', () => {
    const view = code('components/admin/sections/powerSyncService/PowerSyncServiceView.tsx');
    for (const label of ['Overview', 'Sync stats', 'Replication', 'Processed', 'Details']) {
      expect(view).toContain(`label: '${label}'`);
    }
    expect(view).not.toMatch(/label: 'Pending/);
  });

  it('media storage: no "not yet implemented" text', () => {
    expect(read('components/admin/sections/imageStorage/ImageStorageView.tsx')).not.toMatch(/not yet implemented/i);
  });

  it('verify auth: 2FA and Zitadel run in the app; only the passkey test opens the browser', () => {
    const vm = code('viewModels/admin/useVerifyAuthViewModel.ts');
    expect(vm).toContain('checkTotp');
    expect(vm).toContain('checkZitadel');
    const view = code('components/admin/sections/verifyAuthMigration/VerifyAuthMigrationView.tsx');
    expect(view.match(/Linking\.openURL/g)).toHaveLength(1);
    expect(view).toContain('/verify-auth');
  });

  it('statistics: no top-N cut of the specialty charts', () => {
    const view = code('components/admin/sections/statistics/StatisticsView.tsx');
    expect(view).not.toMatch(/\.slice\(0,\s*(8|10)\)/);
    expect(view).not.toMatch(/Showing top/);
  });
});
