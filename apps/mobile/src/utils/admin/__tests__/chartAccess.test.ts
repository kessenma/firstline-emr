// chartAccess: the phone's Chart Access Record (admin parity M6b) asks the record route the
// web's way (filters, local day bounds, the CSV), reads the route's answers without trusting
// their shape, and asks before a shorter retention removes entries (D10).
import { CHART_ACCESS_RETENTION_CHOICES } from '@firstline/shared/care-team';
import {
  CHART_ACCESS_PAGE_SIZE,
  NO_CHART_ACCESS_FILTERS,
  appendRows,
  chartAccessCountText,
  chartAccessCsvFileName,
  chartAccessCsvPath,
  chartAccessFilterCount,
  chartAccessFiltered,
  chartAccessHasMore,
  chartAccessPagePath,
  chartAccessPatientLabel,
  chartAccessPersonLabel,
  chartAccessQuery,
  chartAccessTime,
  readAdminLooks,
  readChartAccessPage,
  retentionConfirmText,
  retentionLabel,
  type ChartAccessFilters,
} from '../chartAccess';

const f = (over: Partial<ChartAccessFilters> = {}): ChartAccessFilters => ({ ...NO_CHART_ACCESS_FILTERS, ...over });

function params(qs: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of qs.split('&').filter(Boolean)) {
    const [k, v] = part.split('=');
    out[decodeURIComponent(k)] = decodeURIComponent(v ?? '');
  }
  return out;
}

const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  occurredAt: '2026-12-20T09:15:00.000Z',
  recordedAt: '2026-12-20T09:15:02.000Z',
  action: 'open',
  source: 'phone',
  reason: null,
  user: { id: 'u-1', name: 'Sara Haddad', email: 'sara@example.test' },
  patient: { id: 'p-1234567890', displayName: 'Samir Awad' },
  ...over,
});

describe('chartAccessQuery', () => {
  it('sends nothing for no filters, and the extras first', () => {
    expect(chartAccessQuery(NO_CHART_ACCESS_FILTERS)).toBe('');
    expect(chartAccessQuery(NO_CHART_ACCESS_FILTERS, { page: '2', limit: '50' })).toBe('page=2&limit=50');
  });

  it('sends person, patient, action, and encodes the name part', () => {
    const p = params(chartAccessQuery(f({ userId: 'u-1', patientId: 'p-1', patient: ' Abu Ali&co ', action: 'look-ended' })));
    expect(p).toEqual({ userId: 'u-1', patientId: 'p-1', patient: 'Abu Ali&co', action: 'look-ended' });
  });

  it('leaves out a name part under two letters (the route ignores it too)', () => {
    expect(params(chartAccessQuery(f({ patient: ' S ' })))).toEqual({});
    expect(params(chartAccessQuery(f({ patient: 'Sa' }))).patient).toBe('Sa');
  });

  it('turns the days into the start and end of the local day', () => {
    const p = params(chartAccessQuery(f({ from: '2026-12-01', to: '2026-12-03' })));
    expect(p.from).toBe(new Date(2026, 11, 1, 0, 0, 0, 0).toISOString());
    expect(p.to).toBe(new Date(2026, 11, 3, 23, 59, 59, 999).toISOString());
  });

  it('drops a day that is not a real date', () => {
    expect(params(chartAccessQuery(f({ from: '2026-02-30', to: 'soon' })))).toEqual({});
  });

  it('builds the page path with the page size and the people list, and the CSV path', () => {
    const page = chartAccessPagePath(f({ action: 'look' }), 3);
    expect(page.startsWith('/admin/GET/chart-access?')).toBe(true);
    expect(params(page.split('?')[1])).toEqual({
      page: '3',
      limit: String(CHART_ACCESS_PAGE_SIZE),
      people: '1',
      action: 'look',
    });
    expect(chartAccessCsvPath(f({ userId: 'u-1' }))).toBe('/admin/GET/chart-access?format=csv&userId=u-1');
    expect(chartAccessCsvFileName(new Date('2026-12-30T10:00:00Z'))).toBe('chart-access-2026-12-30.csv');
  });
});

describe('filters', () => {
  it('counts the set filters; a patient id and a name part count once', () => {
    expect(chartAccessFiltered(NO_CHART_ACCESS_FILTERS)).toBe(false);
    expect(chartAccessFilterCount(NO_CHART_ACCESS_FILTERS)).toBe(0);
    expect(chartAccessFiltered(f({ patient: '  ' }))).toBe(false);
    expect(chartAccessFilterCount(f({ userId: 'u', patientId: 'p', patient: 'x', from: '2026-12-01', action: 'open' }))).toBe(4);
  });
});

describe('readChartAccessPage', () => {
  it('reads rows, total, retention and people', () => {
    const page = readChartAccessPage({
      rows: [row('r1'), row('r2', { source: 'web', action: 'look', reason: 'Night cover for ward 3' })],
      total: 120,
      page: 1,
      limit: 50,
      retentionDays: 2190,
      people: [{ id: 'u-1', name: 'Sara Haddad', email: null }, { nope: true }],
    });
    expect(page.rows.map(r => r.id)).toEqual(['r1', 'r2']);
    expect(page.rows[1]).toMatchObject({ source: 'web', action: 'look', reason: 'Night cover for ward 3' });
    expect(page.total).toBe(120);
    expect(page.retentionDays).toBe(2190);
    expect(page.people).toEqual([{ id: 'u-1', name: 'Sara Haddad', email: null }]);
  });

  it('leaves out rows it cannot read and survives an odd answer', () => {
    const page = readChartAccessPage({
      rows: [row('ok'), row('bad-action', { action: 'peek' }), row('no-user', { user: null }), 'x'],
    });
    expect(page.rows.map(r => r.id)).toEqual(['ok']);
    expect(page.total).toBe(1);
    expect(page.retentionDays).toBeNull();
    expect(readChartAccessPage(null)).toEqual({ rows: [], total: 0, retentionDays: null, people: [] });
  });

  it('keeps a deleted patient (no name)', () => {
    const page = readChartAccessPage({ rows: [row('d', { action: 'delete', patient: { id: 'p-9', displayName: null } })], total: 1 });
    expect(chartAccessPatientLabel(page.rows[0])).toBe('Deleted patient');
  });
});

describe('readAdminLooks', () => {
  it('reads the running looks and leaves out broken ones', () => {
    const looks = readAdminLooks({
      looks: [
        {
          id: 'l1',
          patientId: 'p-1',
          reason: 'Covering the night shift',
          startedAt: '2026-12-30T01:00:00.000Z',
          endsAt: '2026-12-31T01:00:00.000Z',
          user: { id: 'u-2', name: null, email: 'omar@example.test' },
          patient: { id: 'p-1', displayName: 'Samir Awad' },
        },
        { id: 'l2', endsAt: '2026-12-31T01:00:00.000Z', user: { id: 'u-3' } },
      ],
    });
    expect(looks).toHaveLength(1);
    expect(looks[0]).toMatchObject({ id: 'l1', reason: 'Covering the night shift', patient: { displayName: 'Samir Awad' } });
    expect(readAdminLooks({})).toEqual([]);
    expect(readAdminLooks(null)).toEqual([]);
  });
});

describe('paging', () => {
  it('adds a page without repeating rows', () => {
    const first = readChartAccessPage({ rows: [row('a'), row('b')] }).rows;
    const next = readChartAccessPage({ rows: [row('b'), row('c')] }).rows;
    expect(appendRows(first, next).map(r => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('has more while fewer rows are shown than the total', () => {
    expect(chartAccessHasMore(50, 120)).toBe(true);
    expect(chartAccessHasMore(120, 120)).toBe(false);
    expect(chartAccessHasMore(0, 0)).toBe(false);
  });

  it('says how many are shown', () => {
    expect(chartAccessCountText(1, 1)).toBe('1 entry');
    expect(chartAccessCountText(50, 120)).toBe('50 of 120 entries');
    expect(chartAccessCountText(3, 3)).toBe('3 entries');
  });
});

describe('words', () => {
  it('names a person by name, email, or a short account id', () => {
    expect(chartAccessPersonLabel({ id: 'u-1', name: 'Sara', email: 's@x.test' })).toBe('Sara');
    expect(chartAccessPersonLabel({ id: 'u-1', name: null, email: 's@x.test' })).toBe('s@x.test');
    expect(chartAccessPersonLabel({ id: 'abcdef123456', name: null, email: null })).toBe('Account abcdef12');
  });

  it('writes the time on the phone clock', () => {
    const d = new Date(2026, 11, 3, 7, 5);
    expect(chartAccessTime(d.toISOString())).toBe('3 Dec 2026, 07:05');
    expect(chartAccessTime('not a time')).toBe('not a time');
  });
});

describe('retention', () => {
  it('names each choice', () => {
    for (const c of CHART_ACCESS_RETENTION_CHOICES) expect(retentionLabel(c.days)).toBe(c.label);
    expect(retentionLabel(42)).toBe('42 days');
  });

  it('asks first only when the period gets shorter (or the current one is unknown)', () => {
    expect(retentionConfirmText(365, 2190)).toBeNull();
    expect(retentionConfirmText(2190, 2190)).toBeNull();
    expect(retentionConfirmText(2190, 365)).toMatch(/^Keep the record for 1 year\? Entries older than that are removed for good/);
    expect(retentionConfirmText(null, 3650)).not.toBeNull();
  });
});
