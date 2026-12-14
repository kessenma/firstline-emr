// useProblemCodeSearch: offline results at once, the server's answer for the same query after
// a short delay, and silent fallback when the server can't be reached.
import { renderHook, act } from '@testing-library/react-native';

jest.mock('../../../../config', () => ({ getApiUrl: () => 'https://example.invalid/api' }));
jest.mock('../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => null } }));

import { SERVER_SEARCH_DELAY_MS, useProblemCodeSearch } from '../useProblemCodeSearch';
import { codeSourceLine as sourceLine } from '../../../../utils/icd10Codes';

const DOWN = [{ code: 'Q90.9', display: 'Down syndrome, unspecified' }];

describe('useProblemCodeSearch', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows offline results first, then the server answer for the same query', async () => {
    let resolve: (v: typeof DOWN | null) => void = () => {};
    const fetchCodes = jest.fn(() => new Promise<typeof DOWN | null>((r) => (resolve = r)));
    const { result } = renderHook(() => useProblemCodeSearch(true, { fetchCodes }));

    act(() => result.current.setQuery('asthma'));
    expect(result.current.source).toBe('phone');
    expect(result.current.results.length).toBeGreaterThan(0);
    expect(result.current.checking).toBe(true);
    expect(fetchCodes).not.toHaveBeenCalled();

    act(() => jest.advanceTimersByTime(SERVER_SEARCH_DELAY_MS));
    expect(fetchCodes).toHaveBeenCalledWith('asthma');
    await act(async () => resolve(DOWN));
    expect(result.current.source).toBe('server');
    expect(result.current.results).toEqual(DOWN);
    expect(result.current.checking).toBe(false);

    // Typing on: the phone's results again until the server answers the new query.
    act(() => result.current.setQuery('asthma unsp'));
    expect(result.current.source).toBe('phone');
  });

  it('keeps the offline results when the server fails', async () => {
    const fetchCodes = jest.fn(async () => null);
    const { result } = renderHook(() => useProblemCodeSearch(true, { fetchCodes }));
    act(() => result.current.setQuery('malaria'));
    const offline = result.current.results;
    await act(async () => {
      jest.advanceTimersByTime(SERVER_SEARCH_DELAY_MS);
    });
    expect(fetchCodes).toHaveBeenCalledTimes(1);
    expect(result.current.source).toBe('phone');
    expect(result.current.results).toEqual(offline);
    expect(result.current.checking).toBe(false);
    expect(sourceLine(result.current)).toMatch(/^From the 3,9\d\d common codes on this phone\.$/);
  });

  it('asks the server once per pause in typing, and not for short queries', async () => {
    const fetchCodes = jest.fn(async () => null);
    const { result } = renderHook(() => useProblemCodeSearch(true, { fetchCodes }));
    act(() => result.current.setQuery('a'));
    act(() => jest.advanceTimersByTime(SERVER_SEARCH_DELAY_MS * 2));
    expect(fetchCodes).not.toHaveBeenCalled();
    expect(result.current.searchable).toBe(false);
    act(() => result.current.setQuery('as'));
    act(() => jest.advanceTimersByTime(100));
    act(() => result.current.setQuery('ast'));
    await act(async () => {
      jest.advanceTimersByTime(SERVER_SEARCH_DELAY_MS);
    });
    expect(fetchCodes).toHaveBeenCalledTimes(1);
    expect(fetchCodes).toHaveBeenCalledWith('ast');
  });

  it('resets when the form closes and does nothing while inactive', () => {
    const fetchCodes = jest.fn(async () => null);
    const { result, rerender } = renderHook(({ on }: { on: boolean }) => useProblemCodeSearch(on, { fetchCodes }), {
      initialProps: { on: true },
    });
    act(() => result.current.setQuery('asthma'));
    rerender({ on: false });
    expect(result.current.query).toBe('');
    expect(result.current.results).toEqual([]);
    act(() => jest.advanceTimersByTime(SERVER_SEARCH_DELAY_MS * 2));
    expect(fetchCodes).not.toHaveBeenCalled();
  });

  it('says where results come from', () => {
    const base = { offlineCount: 3922, checking: false };
    expect(sourceLine({ ...base, source: 'phone', results: [] })).toContain('Not in the 3,922 common codes');
    expect(sourceLine({ ...base, source: 'server', results: DOWN })).toBe('From the full code list on the server.');
    expect(sourceLine({ ...base, source: 'server', results: [] })).toBe('No ICD-10 code matches.');
    expect(sourceLine({ ...base, checking: true, source: 'phone', results: DOWN })).toContain('Checking the full list');
  });
});
