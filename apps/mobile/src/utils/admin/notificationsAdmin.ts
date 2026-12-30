// apps/mobile/src/utils/admin/notificationsAdmin.ts
//
// The rules behind Admin › Notifications on the phone (docs/features/admin-parity, M2): query
// strings for the central and per-person lists, the push devices filter, the send form's list
// helpers and the words a row shows. The web's section is
// apps/web/components/adminDashboard/sections/notifications/; these follow it. Pure: no React
// Native imports.

// ── Central notifications ──

/**
 * The Category filter: "all" or one of the notifications table's own types. The route refuses
 * anything else with 400. Same values as the web's centralNotificationCategories.ts (a test
 * compares them).
 */
export const CENTRAL_NOTIFICATION_CATEGORIES: { value: string; label: string }[] = [
  { value: 'all', label: 'All Categories' },
  { value: 'message', label: 'Message' },
  { value: 'alert', label: 'Alert' },
];

/** The Notification Type filter: the route matches these against the message text. */
export const CENTRAL_NOTIFICATION_KINDS: { value: string; label: string }[] = [
  { value: 'all', label: 'All Types' },
  { value: 'new_patient', label: 'New Patient' },
  { value: 'specialty_assigned', label: 'Specialty Assigned' },
];

/** The Clinician Specialty filter, as the web offers it (the route matches `specialty: <name>`). */
export const CENTRAL_NOTIFICATION_SPECIALTIES: string[] = [
  'Cardiology',
  'Dermatology',
  'Endocrinology',
  'Gastroenterology',
  'Neurology',
  'Oncology',
  'Orthopedics',
  'Pediatrics',
  'Psychiatry',
  'Urology',
];

/** The type filter of the per-person list (the notifications table's own types). */
export const USER_NOTIFICATION_TYPES: { value: string; label: string }[] = [
  { value: 'all', label: 'All Types' },
  { value: 'message', label: 'Message' },
  { value: 'alert', label: 'Alert' },
];

export const CENTRAL_PAGE_SIZE = 15;
export const USER_NOTIFICATIONS_PAGE_SIZE = 15;

export interface CentralNotificationFilters {
  patientId: string | null;
  userId: string | null;
  type: string | null;
  notificationType: string | null;
  specialty: string | null;
}

export const NO_CENTRAL_FILTERS: CentralNotificationFilters = {
  patientId: null,
  userId: null,
  type: null,
  notificationType: null,
  specialty: null,
};

/** One row of GET /api/admin/GET/central-notifications. */
export interface CentralNotification {
  id: string;
  message: string;
  type: string;
  createdAt: string;
  patientId?: string | null;
  redirectTo?: string | null;
  subject?: string | null;
  recipientCount: number;
  readCount: number;
}

/** One page of a paged admin list (central and per-person notifications). */
export interface PagedAnswer<T> {
  notifications: T[];
  totalCount: number;
  totalPages: number;
}

function add(params: string[], key: string, value: string | null | undefined): void {
  const text = value?.trim();
  if (text && text !== 'all') params.push(`${key}=${encodeURIComponent(text)}`);
}

/** The query string the web builds for one page (same keys, same "all" rule). */
export function centralQuery(filters: CentralNotificationFilters, page: number, limit = CENTRAL_PAGE_SIZE): string {
  const params: string[] = [];
  add(params, 'patientId', filters.patientId);
  add(params, 'userId', filters.userId);
  add(params, 'type', filters.type);
  add(params, 'notificationType', filters.notificationType);
  add(params, 'specialty', filters.specialty);
  params.push(`page=${page}`, `limit=${limit}`);
  return `?${params.join('&')}`;
}

export interface UserNotificationFilters {
  userId: string | null;
  type: string | null;
}

export function userNotificationsQuery(
  filters: UserNotificationFilters,
  page: number,
  limit = USER_NOTIFICATIONS_PAGE_SIZE,
): string {
  const params: string[] = [];
  add(params, 'userId', filters.userId);
  add(params, 'type', filters.type);
  params.push(`page=${page}`, `limit=${limit}`);
  return `?${params.join('&')}`;
}

/** Whether another page follows the pages already read. */
export function hasMorePages(pagesRead: number, totalPages: number): boolean {
  return pagesRead < (totalPages || 0);
}

/** How many filters are set (shown on the Filters button). */
export function activeFilterCount(filters: object): number {
  return Object.values(filters).filter(v => typeof v === 'string' && v.trim() !== '' && v !== 'all').length;
}

/**
 * The words a central row leads with, as the web's table says them: "Specialty <name>
 * assigned", "New patient from <place>", or the category.
 */
export function centralNotificationLabel(n: Pick<CentralNotification, 'message' | 'type'>): string {
  const message = n.message || '';
  if (message.includes('New case requires attention for your specialty')) {
    const specialty = /specialty: ([^.]+)/.exec(message)?.[1] ?? 'Unknown';
    return `Specialty ${specialty} assigned`;
  }
  if (message.includes('completed their intake form')) {
    const place = /from ([^.]+)/.exec(message)?.[1] ?? 'Unknown';
    return `New patient from ${place}`;
  }
  return n.type;
}

/** A stored notification type in words: "patient_update" → "Patient update". */
export function categoryWord(type: string | null | undefined): string {
  const words = (type ?? '').replace(/_/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Notification';
}

/** "First Last", or the email when the account has no name (as the web's recipientName). */
export function personName(first: string | null | undefined, last: string | null | undefined, email: string): string {
  const name = [first, last]
    .map(part => (part ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return name || email;
}

/** Text typed into an id filter, or a sentence that says why it is not an id. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function idFilterProblem(text: string, what: string): string | null {
  const value = text.trim();
  if (!value) return null;
  return UUID.test(value) ? null : `That is not a ${what} id. Paste the whole id.`;
}

/** Date and time in one fixed form, never the device locale's (a clinical-app rule). */
export function noticeTime(value: string | Date | null | undefined): string {
  if (!value) return '';
  const text = typeof value === 'string' ? value.replace(' ', 'T') : value.toISOString();
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return String(value);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// ── Push devices ──

/** One row of GET /api/admin/push-devices. */
export interface PushDevice {
  id: string;
  userId: string | null;
  platform: string;
  environment: string;
  isActive: boolean;
  lastSeenAt: string;
  deviceId: string | null;
  deviceModel: string | null;
  appVersion: string | null;
  buildNumber: string | null;
  createdAt: string;
  userName: string | null;
  userEmail: string | null;
}

export interface PushDeviceStats {
  totalDevices: number;
  activeDevices: number;
  inactiveDevices: number;
  iosDevices: number;
  androidDevices: number;
  devEnvironment: number;
  prodEnvironment: number;
}

export interface PushDeviceFilters {
  search: string;
  platform: 'all' | 'ios' | 'android';
  status: 'all' | 'active' | 'inactive';
  environment: 'all' | 'prod' | 'dev';
}

export const NO_DEVICE_FILTERS: PushDeviceFilters = {
  search: '',
  platform: 'all',
  status: 'all',
  environment: 'all',
};

/**
 * The devices the filters keep, as the web filters them. The search reads the person's name
 * and email, the model and the device id (the push token is not shown, so not searched).
 */
export function filterPushDevices(devices: PushDevice[], filters: PushDeviceFilters): PushDevice[] {
  const query = filters.search.trim().toLowerCase();
  return devices.filter(d => {
    if (filters.platform !== 'all' && d.platform !== filters.platform) return false;
    if (filters.status === 'active' && !d.isActive) return false;
    if (filters.status === 'inactive' && d.isActive) return false;
    if (filters.environment !== 'all' && d.environment !== filters.environment) return false;
    if (!query) return true;
    return [d.userName, d.userEmail, d.deviceModel, d.deviceId].some(v => (v ?? '').toLowerCase().includes(query));
  });
}

/** The rows of a device list answer that carry what a card needs; others are left out. */
export function usableDevices(rows: unknown): PushDevice[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter(
    (d): d is PushDevice =>
      !!d && typeof d === 'object' && typeof (d as PushDevice).id === 'string' && typeof (d as PushDevice).platform === 'string',
  );
}

/** "Name", the email when there is no name, or "No account" for a device nobody owns. */
export function deviceOwner(d: Pick<PushDevice, 'userName' | 'userEmail'>): string {
  const name = (d.userName ?? '').trim();
  return name || (d.userEmail ?? '').trim() || 'No account';
}

export function platformLabel(platform: string): string {
  if (platform === 'ios') return 'iOS';
  if (platform === 'android') return 'Android';
  return platform;
}

export function environmentLabel(environment: string): string {
  if (environment === 'prod') return 'Production';
  if (environment === 'dev') return 'Development';
  return environment;
}

// ── Push monitoring ──

/** GET /api/notifications/health: the notifications server's answer, or the route's own. */
export interface PushServerHealth {
  status: string;
  service?: string;
  uptime?: number;
  timestamp?: string;
  database_connected?: boolean;
  gorush_connected?: boolean;
  components?: Record<string, string>;
  error?: string;
}

/** GET /api/notifications/gorush-health. */
export interface PushGatewayHealth {
  status: string;
  service?: string;
  error?: string;
}

/** GET /api/notifications/stats (all zeros when the push server can't be asked). */
export interface PushStats {
  total_sent: number;
  ios_sent: number;
  android_sent: number;
  failed: number;
  last_24h: number;
  last_hour: number;
}

/** Uptime as the web shows it: "2d 5h 30m", "4h 10m", "3m 20s", "12s". */
export function formatUptime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

/** A health answer's status in words: Healthy, Unhealthy, or the status as sent. */
export function healthWord(status: string | undefined | null): string {
  const s = (status ?? '').toLowerCase();
  if (s === 'healthy' || s === 'ok') return 'Healthy';
  if (s === 'unhealthy' || s === 'down' || s === 'error') return 'Unhealthy';
  if (s === 'not_configured') return 'Not set up';
  return status ? String(status) : 'Unknown';
}

export function isHealthy(status: string | undefined | null): boolean {
  const s = (status ?? '').toLowerCase();
  return s === 'healthy' || s === 'ok';
}

/** The parts the notifications server reports, in a fixed order with their names. */
const COMPONENT_NAMES: Record<string, string> = {
  database: 'Database',
  apns: 'Apple push',
  patient_bot: 'Patient bot',
  staff_bot: 'Staff bot',
};
export function healthComponents(health: PushServerHealth | null): { key: string; label: string; status: string }[] {
  const components = health?.components ?? {};
  return Object.keys(components).map(key => ({
    key,
    label: COMPONENT_NAMES[key] ?? key,
    status: components[key],
  }));
}

// ── Send form ──

export interface NoticeLink {
  url: string;
  displayName: string;
}

/**
 * The description field's list buttons, as the web's: with text selected, every selected line
 * gets the prefix ("1. ", "2. " … for a numbered list); with none, the prefix goes in at the
 * cursor. Answers the new text and where the cursor goes.
 */
export function insertListPrefix(
  value: string,
  selection: { start: number; end: number },
  prefix: '- ' | '1. ',
): { value: string; cursor: number } {
  const start = Math.max(0, Math.min(selection.start, value.length));
  const end = Math.max(start, Math.min(selection.end, value.length));
  const before = value.slice(0, start);
  const selected = value.slice(start, end);
  const after = value.slice(end);
  if (selected) {
    const prefixed = selected
      .split('\n')
      .map((line, i) => (prefix === '1. ' ? `${i + 1}. ${line}` : `${prefix}${line}`))
      .join('\n');
    return { value: before + prefixed + after, cursor: start + prefixed.length };
  }
  return { value: before + prefix + after, cursor: start + prefix.length };
}

/** The links to send: trimmed, without rows that have no address. Null when none are left. */
export function linksToSend(links: NoticeLink[]): NoticeLink[] | null {
  const kept = links
    .map(l => ({ url: l.url.trim(), displayName: l.displayName.trim() }))
    .filter(l => l.url.length > 0)
    .map(l => ({ url: l.url, displayName: l.displayName || l.url }));
  return kept.length > 0 ? kept : null;
}

/** The upload route takes PNG, JPG and WebP up to 10 MB; anything else is refused there. */
export const NOTICE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
export const NOTICE_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

/** Why a picked photo can't be attached, before it is sent, or null when it can. */
export function noticeImageProblem(type: string | undefined, size: number | undefined): string | null {
  if (type && !NOTICE_IMAGE_TYPES.includes(type.toLowerCase())) {
    return 'Only PNG, JPG and WebP pictures can be attached.';
  }
  if (typeof size === 'number' && size > NOTICE_IMAGE_MAX_BYTES) {
    return 'The picture is larger than 10 MB.';
  }
  return null;
}

/** "1.2 MB", "340 KB". */
export function fileSizeText(bytes: number | undefined): string {
  if (!bytes || bytes < 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
