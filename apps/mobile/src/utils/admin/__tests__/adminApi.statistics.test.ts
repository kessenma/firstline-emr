// adminApi.getStatistics (the Statistics screen's server path, used when the local database
// isn't ready): counts as the routes give them. With limit=1 a list route's totalPages is the
// number of rows (Math.ceil(count / 1)); it was multiplied by 10. No route gives last week or
// last month signups, so they are unknown (null), not 0.
import { adminApi } from '../adminApi';

jest.mock('../../../utils/storage', () => ({
  storageUtils: { getToken: jest.fn(() => 'test-token') },
}));

const ROUTES: Record<string, unknown> = {
  '/admin/GET/new-users': { users: [{}], totalPages: 3, currentPage: 1 },
  '/admin/GET/existing-users': { users: [] },
  '/admin/GET/denied-users': { users: [{}], totalPages: 2, currentPage: 1 },
  '/admin/GET/existing-admins': { admins: [] },
  '/admin/GET/statistics/doctor-specialty-spread': { specialtyBreakdown: [] },
  '/admin/GET/med-orders': { totalOrders: 7 },
  '/admin/GET/user-notifications': { totalCount: 5 },
};

describe('adminApi.getStatistics', () => {
  beforeEach(() => {
    (globalThis as any).fetch = jest.fn(async (url: string) => {
      const path = Object.keys(ROUTES).find((p) => url.includes(`/api${p}?`) || url.endsWith(`/api${p}`));
      const body = path ? ROUTES[path] : { message: 'not found' };
      return {
        ok: !!path,
        status: path ? 200 : 404,
        statusText: '',
        json: async () => body,
        text: async () => JSON.stringify(body),
      };
    });
  });

  it('takes the pending and denied counts from totalPages at one per page', async () => {
    const stats = await adminApi.getStatistics();
    expect(stats.userCounts.newSignups).toBe(3);
    expect(stats.userCounts.deniedUsers).toBe(2);
    const urls = ((globalThis as any).fetch as jest.Mock).mock.calls.map(([u]) => String(u));
    expect(urls.find((u) => u.includes('/new-users'))).toContain('limit=1');
    expect(urls.find((u) => u.includes('/denied-users'))).toContain('limit=1');
  });

  it('says last week and last month signups are unknown', async () => {
    const stats = await adminApi.getStatistics();
    expect(stats.activityMetrics).toEqual({
      medicalOrdersCount: 7,
      notificationsCount: 5,
      lastWeekSignups: null,
      lastMonthSignups: null,
    });
  });
});
