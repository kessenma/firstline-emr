// notificationsAdmin: the rules behind Admin › Notifications on the phone (admin-parity M2),
// held to what the web's section does.
import fs from 'fs';
import path from 'path';
import {
  activeFilterCount,
  categoryWord,
  CENTRAL_NOTIFICATION_CATEGORIES,
  centralNotificationLabel,
  centralQuery,
  deviceOwner,
  fileSizeText,
  filterPushDevices,
  formatUptime,
  hasMorePages,
  healthComponents,
  healthWord,
  idFilterProblem,
  insertListPrefix,
  linksToSend,
  NO_CENTRAL_FILTERS,
  NO_DEVICE_FILTERS,
  noticeImageProblem,
  noticeTime,
  personName,
  usableDevices,
  userNotificationsQuery,
  type PushDevice,
} from '../notificationsAdmin';

const ROOT = path.join(__dirname, '../../../../../..');
const WEB_SECTION = path.join(ROOT, 'apps/web/components/adminDashboard/sections/notifications');

describe('central notifications', () => {
  it('builds the query string the web builds, leaving out "all" and empty filters', () => {
    expect(centralQuery(NO_CENTRAL_FILTERS, 1)).toBe('?page=1&limit=15');
    expect(
      centralQuery(
        {
          patientId: ' 2b1c7a52-3f1e-4c55-9d1b-1a2b3c4d5e6f ',
          userId: null,
          type: 'alert',
          notificationType: 'all',
          specialty: 'Cardiology',
        },
        3,
      ),
    ).toBe('?patientId=2b1c7a52-3f1e-4c55-9d1b-1a2b3c4d5e6f&type=alert&specialty=Cardiology&page=3&limit=15');
  });

  it('offers the same categories as the web (the route refuses others)', () => {
    const web = fs.readFileSync(path.join(WEB_SECTION, 'centralNotificationCategories.ts'), 'utf8');
    const webValues = [...web.matchAll(/value: "([^"]+)"/g)].map(m => m[1]);
    expect(CENTRAL_NOTIFICATION_CATEGORIES.map(c => c.value)).toEqual(webValues);
  });

  it('leads with the words the web table shows', () => {
    expect(
      centralNotificationLabel({ type: 'message', message: 'New case requires attention for your specialty: Cardiology.' }),
    ).toBe('Specialty Cardiology assigned');
    expect(
      centralNotificationLabel({ type: 'message', message: 'A patient from Amman completed their intake form.' }),
    ).toBe('New patient from Amman completed their intake form');
    expect(centralNotificationLabel({ type: 'alert', message: 'Something else' })).toBe('alert');
  });

  it('puts a stored type in words', () => {
    expect(categoryWord('patient_update')).toBe('Patient update');
    expect(categoryWord('alert')).toBe('Alert');
    expect(categoryWord('')).toBe('Notification');
  });

  it('pages until the last one', () => {
    expect(hasMorePages(1, 3)).toBe(true);
    expect(hasMorePages(3, 3)).toBe(false);
    expect(hasMorePages(0, 0)).toBe(false);
  });

  it('counts the filters that are set', () => {
    expect(activeFilterCount(NO_CENTRAL_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...NO_CENTRAL_FILTERS, type: 'all', specialty: 'Urology', userId: 'x' })).toBe(2);
  });

  it('says when a typed id is not an id, before the route answers 400', () => {
    expect(idFilterProblem('', 'patient')).toBeNull();
    expect(idFilterProblem('2b1c7a52-3f1e-4c55-9d1b-1a2b3c4d5e6f', 'patient')).toBeNull();
    expect(idFilterProblem('Layla', 'patient')).toMatch(/not a patient id/);
  });
});

describe('notifications by person', () => {
  it('sends the person id and type as the web does', () => {
    expect(userNotificationsQuery({ userId: null, type: null }, 1)).toBe('?page=1&limit=15');
    expect(userNotificationsQuery({ userId: 'u-1', type: 'message' }, 2)).toBe('?userId=u-1&type=message&page=2&limit=15');
  });

  it('names a person by name, or by email when there is none', () => {
    expect(personName('Omar', ' Haddad ', 'o@example.org')).toBe('Omar Haddad');
    expect(personName(null, '', 'o@example.org')).toBe('o@example.org');
  });
});

const device = (over: Partial<PushDevice>): PushDevice => ({
  id: 'd1',
  userId: 'u1',
  platform: 'ios',
  environment: 'prod',
  isActive: true,
  lastSeenAt: '2026-12-01T10:00:00.000Z',
  deviceId: 'ABC-1',
  deviceModel: 'iPhone 17',
  appVersion: '1.0.1',
  buildNumber: '12',
  createdAt: '2026-11-01T10:00:00.000Z',
  userName: 'Omar Haddad',
  userEmail: 'omar@example.org',
  ...over,
});

describe('push devices', () => {
  const devices = [
    device({ id: 'a' }),
    device({ id: 'b', platform: 'android', isActive: false, deviceModel: 'Pixel 9', userName: 'Sara Odeh', userEmail: 'sara@example.org' }),
    device({ id: 'c', environment: 'dev', userName: null, userEmail: null, userId: null }),
  ];

  it('filters by platform, status, environment and search, as the web', () => {
    const ids = (f: Partial<typeof NO_DEVICE_FILTERS>) =>
      filterPushDevices(devices, { ...NO_DEVICE_FILTERS, ...f }).map(d => d.id);
    expect(ids({})).toEqual(['a', 'b', 'c']);
    expect(ids({ platform: 'android' })).toEqual(['b']);
    expect(ids({ status: 'active' })).toEqual(['a', 'c']);
    expect(ids({ status: 'inactive' })).toEqual(['b']);
    expect(ids({ environment: 'dev' })).toEqual(['c']);
    expect(ids({ search: 'pixel' })).toEqual(['b']);
    expect(ids({ search: 'SARA@' })).toEqual(['b']);
  });

  it('keeps only rows a card can show', () => {
    expect(usableDevices([device({}), { id: 1 }, null, { platform: 'ios' }]).map(d => d.id)).toEqual(['d1']);
    expect(usableDevices(undefined)).toEqual([]);
  });

  it('names the owner, or says nobody owns it', () => {
    expect(deviceOwner(devices[0])).toBe('Omar Haddad');
    expect(deviceOwner({ userName: ' ', userEmail: 'x@example.org' })).toBe('x@example.org');
    expect(deviceOwner(devices[2])).toBe('No account');
  });
});

describe('push monitoring', () => {
  it('shows uptime as the web does', () => {
    expect(formatUptime(12)).toBe('12s');
    expect(formatUptime(200)).toBe('3m 20s');
    expect(formatUptime(4 * 3600 + 600)).toBe('4h 10m');
    expect(formatUptime(2 * 86400 + 5 * 3600 + 30 * 60)).toBe('2d 5h 30m');
  });

  it('puts health in words, and lists the server parts it reports', () => {
    expect(healthWord('healthy')).toBe('Healthy');
    expect(healthWord('unhealthy')).toBe('Unhealthy');
    expect(healthWord('not_configured')).toBe('Not set up');
    expect(healthWord(undefined)).toBe('Unknown');
    expect(healthComponents({ status: 'healthy', components: { database: 'ok', apns: 'not_configured' } })).toEqual([
      { key: 'database', label: 'Database', status: 'ok' },
      { key: 'apns', label: 'Apple push', status: 'not_configured' },
    ]);
    expect(healthComponents(null)).toEqual([]);
  });
});

describe('send form', () => {
  it('puts a list prefix at the cursor, or before every selected line', () => {
    expect(insertListPrefix('Hello', { start: 0, end: 0 }, '- ')).toEqual({ value: '- Hello', cursor: 2 });
    expect(insertListPrefix('a\nb', { start: 0, end: 3 }, '1. ')).toEqual({ value: '1. a\n2. b', cursor: 9 });
    expect(insertListPrefix('x a\nb', { start: 2, end: 5 }, '- ')).toEqual({ value: 'x - a\n- b', cursor: 9 });
    // A stale selection past the end lands at the end.
    expect(insertListPrefix('ab', { start: 9, end: 9 }, '- ')).toEqual({ value: 'ab- ', cursor: 4 });
  });

  it('sends links that have an address, named by their address when unnamed', () => {
    expect(linksToSend([])).toBeNull();
    expect(linksToSend([{ url: ' ', displayName: 'Empty' }])).toBeNull();
    expect(
      linksToSend([
        { url: ' https://example.org/a ', displayName: ' Guide ' },
        { url: 'https://example.org/b', displayName: '' },
        { url: '', displayName: 'nothing' },
      ]),
    ).toEqual([
      { url: 'https://example.org/a', displayName: 'Guide' },
      { url: 'https://example.org/b', displayName: 'https://example.org/b' },
    ]);
  });

  it("says when a picture can't be attached, with the route's own limits", () => {
    expect(noticeImageProblem('image/jpeg', 1000)).toBeNull();
    expect(noticeImageProblem('image/heic', 1000)).toMatch(/PNG, JPG and WebP/);
    expect(noticeImageProblem('image/png', 11 * 1024 * 1024)).toMatch(/10 MB/);
    expect(noticeImageProblem(undefined, undefined)).toBeNull();
    const route = fs.readFileSync(path.join(ROOT, 'apps/web/app/api/notifications/admin/upload-image/route.ts'), 'utf8');
    expect(route).toContain('10 * 1024 * 1024');
    for (const t of ['image/png', 'image/jpeg', 'image/webp']) expect(route).toContain(`"${t}"`);
  });

  it('writes sizes and times in one fixed form', () => {
    expect(fileSizeText(340 * 1024)).toBe('340 KB');
    expect(fileSizeText(1.25 * 1024 * 1024)).toBe('1.3 MB');
    expect(fileSizeText(undefined)).toBe('');
    const local = new Date(2026, 11, 3, 9, 5);
    expect(noticeTime(local)).toBe('3 Dec 2026, 09:05');
    expect(noticeTime('not a date')).toBe('not a date');
    expect(noticeTime(null)).toBe('');
  });
});
