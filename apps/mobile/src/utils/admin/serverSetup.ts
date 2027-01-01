// apps/mobile/src/utils/admin/serverSetup.ts
//
// The rules behind the phone's Server Setup admin section (admin parity M6c), the same as the
// web's (apps/web/components/adminDashboard/sections/server-setup/): every setting by feature
// and level with the filters, the live checks, the running version, stored-file encryption
// and its job. Read from the admin routes; nothing here is synced to phones (plan D6). Secrets
// only ever arrive as the hint the route gives (plan D8): this file never asks for more.
//
// The answers are read field by field: the web keeps its own types (lib/server-config,
// lib/storage/encryption/status.ts), so an older or newer server degrades to "unknown" here
// instead of breaking the screen. Pure: no React Native imports.

import type { ConfigSource, FeatureState, FeatureStatus, VarStatus } from '@firstline/shared/server-config';
import { versionLabel } from '@firstline/shared/version';

export const DOCS = 'https://docs.firstline.care';

// ── Settings and checks (GET /api/admin/GET/server-setup) ──

export type FeatureLevel = FeatureStatus['level'];

export interface ServerCheck {
  id: string;
  label: string;
  /** null: not applicable / not configured. */
  ok: boolean | null;
  detail: string;
}

export interface UpdateCommit {
  sha: string;
  title: string;
  kind: 'new' | 'fix' | 'other';
  url: string;
}

export interface VersionInfo {
  version: string;
  commit: string | null;
  shortCommit: string | null;
  branch: string | null;
  repo: string;
  status: 'off' | 'unknown' | 'current' | 'behind' | 'error';
  behindBy?: number;
  commits?: UpdateCommit[];
  compareUrl?: string;
  checkedAt?: string;
  error?: string;
}

export interface ServerSetupData {
  features: FeatureStatus[];
  checks: ServerCheck[];
  version: VersionInfo | null;
}

export const LEVELS: readonly FeatureLevel[] = ['required', 'recommended', 'optional'];

export const LEVEL_TITLE: Readonly<Record<FeatureLevel, string>> = {
  required: 'Required',
  recommended: 'Recommended',
  optional: 'Optional',
};

export const SOURCE_TEXT: Readonly<Record<ConfigSource, string>> = {
  generated: 'generated',
  domain: 'from your domain',
  fixed: 'default',
  you: 'you add it',
};

export const STATE_TEXT: Readonly<Record<FeatureState, string>> = {
  ready: 'Ready',
  partial: 'Half set up',
  off: 'Off',
};

export type ServerSetupFilter = 'all' | 'missing' | 'you';

export const FILTERS: readonly { id: ServerSetupFilter; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'missing', label: 'Needs attention' },
  { id: 'you', label: 'Things you add' },
];

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

const SOURCES: readonly ConfigSource[] = ['generated', 'domain', 'fixed', 'you'];
const STATES: readonly FeatureState[] = ['ready', 'partial', 'off'];

function readVar(raw: unknown): VarStatus | null {
  const v = obj(raw);
  const name = str(v.name);
  if (!name) return null;
  const need = v.need === 'required' || v.need === 'optional' ? v.need : 'optional';
  return {
    name,
    need: need as VarStatus['need'],
    source: (SOURCES as readonly unknown[]).includes(v.source) ? (v.source as ConfigSource) : 'you',
    secret: v.secret === true,
    buildTime: v.buildTime === true,
    set: v.set === true,
    // The route sends a secret only as its hint ("ab…yz"); that is all the phone shows.
    display: str(v.display),
    description: str(v.description) ?? '',
    ...(str(v.fallback) ? { fallback: str(v.fallback) as string } : {}),
  };
}

function readFeature(raw: unknown): FeatureStatus | null {
  const f = obj(raw);
  const id = str(f.id);
  const label = str(f.label);
  if (!id || !label) return null;
  return {
    id: id as FeatureStatus['id'],
    label,
    level: (LEVELS as readonly unknown[]).includes(f.level) ? (f.level as FeatureLevel) : 'optional',
    summary: str(f.summary) ?? '',
    whenOff: str(f.whenOff) ?? '',
    ...(str(f.docs) ? { docs: str(f.docs) as string } : {}),
    state: (STATES as readonly unknown[]).includes(f.state) ? (f.state as FeatureState) : 'off',
    missing: arr(f.missing).filter((m): m is string => typeof m === 'string'),
    vars: arr(f.vars).map(readVar).filter((v): v is VarStatus => v !== null),
  };
}

function readCheck(raw: unknown): ServerCheck | null {
  const c = obj(raw);
  const id = str(c.id);
  const label = str(c.label);
  if (!id || !label) return null;
  return { id, label, ok: typeof c.ok === 'boolean' ? c.ok : null, detail: str(c.detail) ?? '' };
}

const VERSION_STATUSES = ['off', 'unknown', 'current', 'behind', 'error'] as const;

function readCommit(raw: unknown): UpdateCommit | null {
  const c = obj(raw);
  const sha = str(c.sha);
  const title = str(c.title);
  if (!sha || !title) return null;
  return {
    sha,
    title,
    kind: c.kind === 'new' || c.kind === 'fix' ? c.kind : 'other',
    url: str(c.url) ?? '',
  };
}

export function readVersion(raw: unknown): VersionInfo | null {
  const v = obj(raw);
  const version = str(v.version);
  if (!version) return null;
  const status = (VERSION_STATUSES as readonly unknown[]).includes(v.status)
    ? (v.status as VersionInfo['status'])
    : 'unknown';
  return {
    version,
    commit: str(v.commit),
    shortCommit: str(v.shortCommit),
    branch: str(v.branch),
    repo: str(v.repo) ?? '',
    status,
    ...(typeof v.behindBy === 'number' ? { behindBy: v.behindBy } : {}),
    ...(Array.isArray(v.commits)
      ? { commits: v.commits.map(readCommit).filter((c): c is UpdateCommit => c !== null) }
      : {}),
    ...(str(v.compareUrl) ? { compareUrl: str(v.compareUrl) as string } : {}),
    ...(str(v.checkedAt) ? { checkedAt: str(v.checkedAt) as string } : {}),
    ...(str(v.error) ? { error: str(v.error) as string } : {}),
  };
}

export function readServerSetup(answer: unknown): ServerSetupData {
  const a = obj(answer);
  return {
    features: arr(a.features).map(readFeature).filter((f): f is FeatureStatus => f !== null),
    checks: arr(a.checks).map(readCheck).filter((c): c is ServerCheck => c !== null),
    version: readVersion(a.version),
  };
}

/** Ready of total per level, as the web's three tiles. */
export function setupSummary(features: readonly FeatureStatus[]): Record<FeatureLevel, { ready: number; total: number }> {
  const count = (level: FeatureLevel) => {
    const list = features.filter(f => f.level === level);
    return { ready: list.filter(f => f.state === 'ready').length, total: list.length };
  };
  return { required: count('required'), recommended: count('recommended'), optional: count('optional') };
}

/** The web's filters: needs attention = not ready and not optional; things you add = any var you add. */
export function visibleFeatures(features: readonly FeatureStatus[], filter: ServerSetupFilter): FeatureStatus[] {
  if (filter === 'missing') return features.filter(f => f.state !== 'ready' && f.level !== 'optional');
  if (filter === 'you') return features.filter(f => f.vars.some(v => v.source === 'you'));
  return [...features];
}

/** What a setting's value line says: the value or hint as sent, or that it is not set. */
export function varValueText(v: VarStatus): string {
  if (v.set) return v.display ?? 'set';
  return v.need === 'required' ? 'not set' : 'not set (optional)';
}

/** The setting's description, plus what happens when an optional one stays empty. */
export function varDescription(v: VarStatus): string {
  return v.need === 'optional' && v.fallback && !v.set ? `${v.description} When empty: ${v.fallback}` : v.description;
}

// ── Version ──

/** "1.2.0", "1.2.0 plus 12 commits", "No release yet", "Unknown" (the web's card). */
export function versionTitle(v: VersionInfo): string {
  const raw = v.version ? versionLabel(v.version) : 'unknown';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** The badge beside the version, or null. */
export function versionBadge(v: VersionInfo): string | null {
  if (v.status === 'current') return 'Up to date';
  if (v.status === 'behind') {
    const n = v.behindBy ?? 0;
    return `${n} newer commit${n === 1 ? '' : 's'}`;
  }
  return null;
}

/** The commits the card lists: the notable ones (new, fix), at most 8, or all of them. */
export function versionCommits(v: VersionInfo, showAll: boolean): { shown: UpdateCommit[]; canShowAll: boolean } {
  const all = v.commits ?? [];
  const notable = all.filter(c => c.kind !== 'other');
  const others = all.length - notable.length;
  return {
    shown: showAll ? all : notable.slice(0, 8),
    canShowAll: !showAll && (others > 0 || notable.length > 8),
  };
}

/** The line under a version that isn't compared, or null. */
export function versionStatusLine(v: VersionInfo): string | null {
  if (v.status === 'error') return `Couldn't check for updates: ${v.error ?? 'no answer'}`;
  if (v.status === 'off') return 'The update check is off (FIRSTLINE_UPDATE_CHECK=off).';
  if (v.status === 'unknown') {
    return "Coolify sets the commit and branch on each deploy; this server doesn't have them, so there's nothing to compare.";
  }
  return null;
}

export const COMMIT_KIND_TEXT: Readonly<Record<UpdateCommit['kind'], string>> = { new: 'New', fix: 'Fix', other: 'Other' };

// ── Stored file encryption (GET/POST /api/admin/{GET,POST}/storage-encryption) ──

export type JobState = 'waiting' | 'not-started' | 'running' | 'paused' | 'interrupted' | 'done' | 'attention';
export type JobAction = 'pause' | 'resume' | 'run';

export interface PassCounts {
  checked: number;
  current: number;
  encrypted: number;
  rewrapped: number;
  skipped: number;
  failed: number;
  damaged: number;
  unknownKey: number;
}

export interface PassProblem {
  key: string;
  detail: string;
  at: string;
}

export interface PassSummary {
  kind: 'full' | 'recent' | 'check';
  startedAt: string;
  finishedAt?: string;
  totals: { files: number; bytes: number };
  counts: PassCounts;
  problems: PassProblem[];
}

export interface EncryptionStatus {
  /** Only the key's fingerprint ever arrives (four groups of four hex digits), never a key. */
  current: { state: string; fingerprint?: string; source?: 'setting' | 'file' };
  previous: { state: string; fingerprint?: string };
  job: {
    state: JobState;
    waiting?: string;
    paused: boolean;
    mbPerSecond: number;
    pass: PassSummary | null;
    lastComplete: PassSummary | null;
    previousKeyCanGo: boolean;
  };
}

const JOB_STATES: readonly JobState[] = ['waiting', 'not-started', 'running', 'paused', 'interrupted', 'done', 'attention'];

function readPass(raw: unknown): PassSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = obj(raw);
  const c = obj(p.counts);
  const t = obj(p.totals);
  return {
    kind: p.kind === 'recent' || p.kind === 'check' ? p.kind : 'full',
    startedAt: str(p.startedAt) ?? '',
    ...(str(p.finishedAt) ? { finishedAt: str(p.finishedAt) as string } : {}),
    totals: { files: num(t.files), bytes: num(t.bytes) },
    counts: {
      checked: num(c.checked),
      current: num(c.current),
      encrypted: num(c.encrypted),
      rewrapped: num(c.rewrapped),
      skipped: num(c.skipped),
      failed: num(c.failed),
      damaged: num(c.damaged),
      unknownKey: num(c.unknownKey),
    },
    problems: arr(p.problems)
      .map(raw => {
        const x = obj(raw);
        const key = str(x.key);
        return key ? { key, detail: str(x.detail) ?? '', at: str(x.at) ?? '' } : null;
      })
      .filter((x): x is PassProblem => x !== null),
  };
}

export function readEncryptionStatus(answer: unknown): EncryptionStatus {
  const a = obj(answer);
  const cur = obj(a.current);
  const prev = obj(a.previous);
  const job = obj(a.job);
  return {
    current: {
      state: str(cur.state) ?? 'missing',
      ...(str(cur.fingerprint) ? { fingerprint: str(cur.fingerprint) as string } : {}),
      ...(cur.source === 'setting' || cur.source === 'file' ? { source: cur.source } : {}),
    },
    previous: {
      state: str(prev.state) ?? 'missing',
      ...(str(prev.fingerprint) ? { fingerprint: str(prev.fingerprint) as string } : {}),
    },
    job: {
      state: (JOB_STATES as readonly unknown[]).includes(job.state) ? (job.state as JobState) : 'waiting',
      ...(str(job.waiting) ? { waiting: str(job.waiting) as string } : {}),
      paused: job.paused === true,
      mbPerSecond: num(job.mbPerSecond),
      pass: readPass(job.pass),
      lastComplete: readPass(job.lastComplete),
      previousKeyCanGo: job.previousKeyCanGo === true,
    },
  };
}

export const JOB_BADGE: Readonly<Record<JobState, { text: string; tone: 'good' | 'plain' | 'warn' }>> = {
  done: { text: 'Done', tone: 'good' },
  running: { text: 'Running', tone: 'plain' },
  'not-started': { text: 'Not started yet', tone: 'plain' },
  waiting: { text: 'Waiting', tone: 'plain' },
  paused: { text: 'Paused', tone: 'warn' },
  interrupted: { text: 'Stopped midway', tone: 'warn' },
  attention: { text: 'Needs a look', tone: 'warn' },
};

export function fileSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A time as "3 Dec 2026, 14:05" (no device locale), or "" for none. */
export function whenText(iso: string | undefined | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes(),
  ).padStart(2, '0')}`;
}

/** The current key's line: its fingerprint, or that there is no usable key. */
export function currentKeyLine(s: EncryptionStatus): string {
  if (s.current.state === 'set' && s.current.fingerprint) {
    return `Current key fingerprint ${s.current.fingerprint}${s.current.source === 'file' ? ' (from FIRSTLINE_STORAGE_KEY_FILE)' : ''}.`;
  }
  return 'No usable storage key: see the File encryption key check above.';
}

/** The previous key's line during a rotation, or null. */
export function previousKeyLine(s: EncryptionStatus): string | null {
  if (s.previous.state !== 'set' || !s.previous.fingerprint) return null;
  return `Previous key fingerprint ${s.previous.fingerprint} (FIRSTLINE_STORAGE_KEY_PREVIOUS): files on it still open while the job moves them to the current key.`;
}

/** What the job is doing now, in one line, or null. */
export function jobStateLine(s: EncryptionStatus): string | null {
  const { job } = s;
  if (job.state === 'waiting') return `Not running: ${job.waiting ?? 'waiting'}.`;
  if (job.state === 'not-started') return 'It starts about a minute after the server starts, then checks every stored file once.';
  if (job.state === 'paused') return 'Paused by an admin. Files not yet encrypted stay as they are and still open.';
  if (job.state === 'interrupted' && job.pass) {
    return `Stopped midway after ${plural(job.pass.counts.checked, 'file')} (the server restarted or storage didn't answer). It carries on by itself within a few minutes.`;
  }
  return null;
}

/** A pass in progress: percent done (null without a total) and its line. */
export function passProgress(pass: PassSummary): { percent: number | null; line: string } {
  const percent = pass.totals.files > 0 ? Math.min(100, Math.round((pass.counts.checked / pass.totals.files) * 100)) : null;
  const what =
    pass.kind === 'recent'
      ? 'Checking files stored since the last check'
      : pass.kind === 'check'
        ? 'Opening every stored file whole'
        : 'Checking every stored file';
  return {
    percent,
    line: `${what}: ${pass.counts.checked} of ${plural(pass.totals.files, 'file')} (${fileSize(pass.totals.bytes)} in all), started ${whenText(pass.startedAt)}.`,
  };
}

/** True while a pass is under way (running, paused or stopped midway). */
export function showsPass(s: EncryptionStatus): boolean {
  return !!s.job.pass && (s.job.state === 'running' || s.job.state === 'paused' || s.job.state === 'interrupted');
}

/** The last finished check's line, shown when no pass runs. */
export function lastCheckLine(s: EncryptionStatus): string | null {
  const last = s.job.lastComplete;
  if (!last || s.job.pass) return null;
  return s.job.state === 'done'
    ? `Every stored file is encrypted with the current key. Last check finished ${whenText(last.finishedAt)} (${plural(last.counts.checked, 'file')}).`
    : `Last check finished ${whenText(last.finishedAt)}: ${plural(last.counts.checked, 'file')} checked, some left as they are (below).`;
}

export const PREVIOUS_KEY_CAN_GO =
  "No file is left on the previous key. You can remove FIRSTLINE_STORAGE_KEY_PREVIOUS and redeploy once the notifications server has the new key too. Keep the old key's offline copy for as long as you keep copies of the storage made before the rotation.";

/** The counts rows the web lists: files checked always, the others when not 0. */
export function countRows(pass: PassSummary): [string, number][] {
  const c = pass.counts;
  const rows: [string, number][] = [
    ['Files checked', c.checked],
    ['Already encrypted with the current key', c.current],
    ['Encrypted now', c.encrypted],
    ['Moved from the previous key', c.rewrapped],
    ['Deleted or replaced while checked', c.skipped],
    ['Not moved this time (tried again later)', c.failed],
    ['Damaged', c.damaged],
    ["On a key this server doesn't have", c.unknownKey],
  ];
  return rows.filter(([label, n]) => n > 0 || label === 'Files checked');
}

export const SHOWN_PROBLEMS = 10;

/** The files listed, and how many more the server log names. */
export function problemsShown(pass: PassSummary): { shown: PassProblem[]; more: number } {
  const shown = pass.problems.slice(0, SHOWN_PROBLEMS);
  const more = pass.counts.failed + pass.counts.damaged + pass.counts.unknownKey - shown.length;
  return { shown, more: Math.max(0, more) };
}

/** The read-rate line under the card. */
export function rateLine(s: EncryptionStatus): string {
  const base =
    s.job.mbPerSecond > 0
      ? `Reads at most ${s.job.mbPerSecond} MB a second from storage (FIRSTLINE_STORAGE_JOB_MB_PER_SECOND), and checks new files every six hours.`
      : 'Reads from storage without a limit (FIRSTLINE_STORAGE_JOB_MB_PER_SECOND is 0), and checks new files every six hours.';
  return `${base} Check every file again opens every stored file whole, to find files damaged in storage.`;
}

/** The job's buttons work only with a usable key (the web disables them otherwise). */
export function jobActionsAllowed(s: EncryptionStatus): boolean {
  return s.current.state === 'set';
}
