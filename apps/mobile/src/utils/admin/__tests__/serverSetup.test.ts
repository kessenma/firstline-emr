// Server Setup on the phone (admin parity M6c): the answers read field by field, the web's
// summary and filters, the version card's words and the encryption card's lines. Secrets only
// ever show as the hint the route sends (plan D8).
import type { FeatureStatus } from '@firstline/shared/server-config';
import {
  countRows,
  currentKeyLine,
  jobActionsAllowed,
  jobStateLine,
  lastCheckLine,
  passProgress,
  previousKeyLine,
  problemsShown,
  rateLine,
  readEncryptionStatus,
  readServerSetup,
  setupSummary,
  showsPass,
  varDescription,
  varValueText,
  versionBadge,
  versionCommits,
  versionStatusLine,
  versionTitle,
  visibleFeatures,
  type EncryptionStatus,
} from '../serverSetup';

const feature = (over: Partial<FeatureStatus>): FeatureStatus => ({
  id: 'core' as FeatureStatus['id'],
  label: 'Core',
  level: 'required',
  summary: 'The basics',
  whenOff: 'Nothing works',
  state: 'ready',
  missing: [],
  vars: [],
  ...over,
});

const ANSWER = {
  features: [
    {
      id: 'core',
      label: 'Core',
      level: 'required',
      summary: 'Database and address',
      whenOff: '',
      state: 'ready',
      missing: [],
      vars: [
        {
          name: 'NEXTAUTH_SECRET',
          need: 'required',
          source: 'generated',
          secret: true,
          buildTime: false,
          set: true,
          display: 'ab…yz',
          description: 'Signs sessions.',
        },
      ],
    },
    {
      id: 'email',
      label: 'Email',
      level: 'recommended',
      summary: 'Sends mail',
      whenOff: 'No emails',
      docs: '/self-hosting/email/',
      state: 'partial',
      missing: ['SMTP_HOST'],
      vars: [
        { name: 'SMTP_HOST', need: 'required', source: 'you', secret: false, buildTime: false, set: false, display: null, description: 'Mail server.' },
        { name: 'SMTP_FROM', need: 'optional', source: 'you', secret: false, buildTime: true, set: false, display: null, description: 'Sender.', fallback: 'no-reply@domain' },
      ],
    },
    { id: 'telegram', label: 'Telegram', level: 'optional', summary: 'Bots', whenOff: 'No bots', state: 'off', missing: [], vars: [] },
    { label: 'no id' },
    'junk',
  ],
  checks: [
    { id: 'database', label: 'Database', ok: true, detail: 'answers' },
    { id: 'notifications', label: 'Notifications server', ok: null, detail: 'not configured' },
    { id: 'storage', label: 'Storage', ok: 'yes', detail: 7 },
  ],
  version: {
    version: '1.2.0+12.abc1234',
    commit: 'abc1234def',
    shortCommit: 'abc1234',
    branch: 'main',
    repo: 'kessenma/firstline-emr',
    status: 'behind',
    behindBy: 3,
    commits: [
      { sha: '1', title: 'feat: a', kind: 'new', url: 'https://github.com/x/1' },
      { sha: '2', title: 'chore: b', kind: 'other', url: 'https://github.com/x/2' },
      { sha: '3', title: 'fix: c', kind: 'fix', url: 'https://github.com/x/3' },
    ],
    compareUrl: 'https://github.com/x/compare',
  },
};

describe('readServerSetup', () => {
  const data = readServerSetup(ANSWER);

  it('keeps features and checks it can read and drops the rest', () => {
    expect(data.features.map(f => f.id)).toEqual(['core', 'email', 'telegram']);
    expect(data.checks.map(c => [c.id, c.ok, c.detail])).toEqual([
      ['database', true, 'answers'],
      ['notifications', null, 'not configured'],
      ['storage', null, ''],
    ]);
    expect(readServerSetup(null)).toEqual({ features: [], checks: [], version: null });
  });

  it('shows a secret only as the hint the route sent', () => {
    const secret = data.features[0].vars[0];
    expect(secret.secret).toBe(true);
    expect(varValueText(secret)).toBe('ab…yz');
  });

  it("words a setting's value and description as the web", () => {
    const [host, from] = data.features[1].vars;
    expect(varValueText(host)).toBe('not set');
    expect(varValueText(from)).toBe('not set (optional)');
    expect(varDescription(from)).toBe('Sender. When empty: no-reply@domain');
    expect(varDescription(host)).toBe('Mail server.');
    expect(from.buildTime).toBe(true);
  });

  it('counts ready of total per level', () => {
    expect(setupSummary(data.features)).toEqual({
      required: { ready: 1, total: 1 },
      recommended: { ready: 0, total: 1 },
      optional: { ready: 0, total: 1 },
    });
  });

  it('filters as the web: needs attention leaves out optional, things you add needs a var you add', () => {
    expect(visibleFeatures(data.features, 'all').map(f => f.id)).toEqual(['core', 'email', 'telegram']);
    expect(visibleFeatures(data.features, 'missing').map(f => f.id)).toEqual(['email']);
    expect(visibleFeatures(data.features, 'you').map(f => f.id)).toEqual(['email']);
    expect(visibleFeatures([feature({ state: 'off', level: 'optional' })], 'missing')).toEqual([]);
  });
});

describe('version', () => {
  const v = readServerSetup(ANSWER).version!;

  it('names the version as the web card does', () => {
    expect(versionTitle(v)).toBe('1.2.0 plus 12 commits');
    expect(versionBadge(v)).toBe('3 newer commits');
    expect(versionBadge({ ...v, status: 'current' })).toBe('Up to date');
    expect(versionBadge({ ...v, status: 'off' })).toBeNull();
  });

  it('lists the notable commits, and all of them on request', () => {
    expect(versionCommits(v, false)).toEqual({ shown: [v.commits![0], v.commits![2]], canShowAll: true });
    expect(versionCommits(v, true).shown).toHaveLength(3);
    expect(versionCommits(v, true).canShowAll).toBe(false);
  });

  it('says why a version is not compared', () => {
    expect(versionStatusLine(v)).toBeNull();
    expect(versionStatusLine({ ...v, status: 'off' })).toBe('The update check is off (FIRSTLINE_UPDATE_CHECK=off).');
    expect(versionStatusLine({ ...v, status: 'error', error: 'rate limited' })).toBe(
      "Couldn't check for updates: rate limited",
    );
    expect(versionStatusLine({ ...v, status: 'unknown' })).toMatch(/^Coolify sets the commit/);
  });
});

describe('stored file encryption', () => {
  const pass = {
    kind: 'full',
    startedAt: '2026-12-29T10:00:00.000Z',
    totals: { files: 200, bytes: 3 * 1024 * 1024 },
    counts: { checked: 50, current: 40, encrypted: 9, rewrapped: 0, skipped: 0, failed: 1, damaged: 0, unknownKey: 0 },
    problems: [{ key: 'patients/p1/photo.jpg', kind: 'failed', detail: 'storage timed out', at: '2026-12-29T10:01:00.000Z' }],
  };
  const running: EncryptionStatus = readEncryptionStatus({
    current: { state: 'set', fingerprint: 'ab12 cd34 ef56 7890', source: 'file' },
    previous: { state: 'set', fingerprint: '1111 2222 3333 4444' },
    job: { state: 'running', paused: false, mbPerSecond: 20, pass, lastComplete: null, previousKeyCanGo: false },
  });

  it('shows the key fingerprints, never more', () => {
    expect(currentKeyLine(running)).toBe('Current key fingerprint ab12 cd34 ef56 7890 (from FIRSTLINE_STORAGE_KEY_FILE).');
    expect(previousKeyLine(running)).toMatch(/^Previous key fingerprint 1111 2222 3333 4444 \(FIRSTLINE_STORAGE_KEY_PREVIOUS\)/);
    const none = readEncryptionStatus({ current: { state: 'missing' }, previous: { state: 'missing' }, job: {} });
    expect(currentKeyLine(none)).toBe('No usable storage key: see the File encryption key check above.');
    expect(previousKeyLine(none)).toBeNull();
    expect(jobActionsAllowed(none)).toBe(false);
    expect(jobActionsAllowed(running)).toBe(true);
  });

  it('shows a running pass with its progress and counts', () => {
    expect(showsPass(running)).toBe(true);
    const progress = passProgress(running.job.pass!);
    expect(progress.percent).toBe(25);
    expect(progress.line).toMatch(/^Checking every stored file: 50 of 200 files \(3\.0 MB in all\), started /);
    expect(countRows(running.job.pass!)).toEqual([
      ['Files checked', 50],
      ['Already encrypted with the current key', 40],
      ['Encrypted now', 9],
      ['Not moved this time (tried again later)', 1],
    ]);
    expect(problemsShown(running.job.pass!)).toEqual({ shown: [expect.objectContaining({ key: 'patients/p1/photo.jpg' })], more: 0 });
    expect(rateLine(running)).toMatch(/^Reads at most 20 MB a second/);
  });

  it('words the other job states as the web', () => {
    const at = (state: string, extra: object = {}) =>
      readEncryptionStatus({ current: { state: 'set', fingerprint: 'x' }, previous: {}, job: { state, ...extra } });
    expect(jobStateLine(at('waiting', { waiting: 'no storage' }))).toBe('Not running: no storage.');
    expect(jobStateLine(at('paused', { paused: true }))).toMatch(/^Paused by an admin/);
    expect(jobStateLine(at('interrupted', { pass }))).toMatch(/^Stopped midway after 50 files/);
    const done = at('done', { lastComplete: { ...pass, finishedAt: '2026-12-29T11:00:00.000Z' } });
    expect(showsPass(done)).toBe(false);
    expect(lastCheckLine(done)).toMatch(/^Every stored file is encrypted with the current key\. Last check finished /);
    expect(rateLine(at('done', { mbPerSecond: 0 }))).toMatch(/^Reads from storage without a limit/);
    // Unknown states read as waiting instead of breaking the card.
    expect(at('exploded').job.state).toBe('waiting');
  });
});
