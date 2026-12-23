import { dashboardRowTable, updateDashboardRow } from '../dashboardRow';
import {
  CHART_ARRIVAL_WAIT_MS,
  CHART_GONE_MESSAGE,
  chartOnPhoneState,
} from '../chartOnPhone';

describe('dashboard edits on a phone that holds only some charts', () => {
  it('writes the chart row when the phone holds the chart', async () => {
    const query = jest.fn().mockResolvedValue([{ id: 'p1' }]);
    const update = jest.fn().mockResolvedValue(undefined);
    const table = await updateDashboardRow({ query, update }, 'p1', { status: 'Pre-Op / Cleared' });
    expect(table).toBe('patients');
    expect(query.mock.calls[0][0]).toMatch(/FROM patients WHERE id = \?/);
    expect(query.mock.calls[0][1]).toEqual(['p1']);
    expect(update).toHaveBeenCalledWith('patients', 'p1', { status: 'Pre-Op / Cleared' });
  });

  it("writes the list row when the chart isn't on this phone", async () => {
    const query = jest.fn().mockResolvedValue([]);
    const update = jest.fn().mockResolvedValue(undefined);
    expect(await dashboardRowTable(query, 'p2')).toBe('patient_list');
    await updateDashboardRow({ query, update }, 'p2', { priority: 'Urgent' });
    expect(update).toHaveBeenCalledWith('patient_list', 'p2', { priority: 'Urgent' });
  });
});

describe('a chart arriving at and leaving an open chart screen', () => {
  const base = { loading: false, held: false, wasHeld: false, waitedMs: 0 };

  it('shows the chart while the phone holds it', () => {
    expect(chartOnPhoneState({ ...base, held: true })).toBe('here');
    expect(chartOnPhoneState({ ...base, held: true, wasHeld: true })).toBe('here');
  });

  it('waits for the first read', () => {
    expect(chartOnPhoneState({ ...base, loading: true })).toBe('checking');
  });

  it('a just-granted chart is on its way, then not here after a while', () => {
    expect(chartOnPhoneState({ ...base, waitedMs: 1000 })).toBe('arriving');
    expect(chartOnPhoneState({ ...base, waitedMs: CHART_ARRIVAL_WAIT_MS })).toBe('not-here');
  });

  it('a chart that leaves while open is gone, even during a re-read', () => {
    expect(chartOnPhoneState({ ...base, wasHeld: true })).toBe('gone');
    expect(chartOnPhoneState({ ...base, wasHeld: true, loading: true })).toBe('gone');
    expect(CHART_GONE_MESSAGE).toBe('You no longer have access to this chart.');
  });
});
