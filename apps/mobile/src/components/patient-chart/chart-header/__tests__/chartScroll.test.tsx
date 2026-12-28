// The chart's scroll wiring (Phase 4b): tab lists feed scroll events to the chart's header
// state; outside a chart and inside bottom sheets the lists get no handlers.
import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import {
  ChartScrollProvider,
  useChartHeaderCollapse,
  useChartScrollHandlers,
  type ChartScrollHandlers,
} from '../chartScroll';
import { InsideBottomSheetContext } from '../../../insideBottomSheet';

let clock = 1_000;
const now = () => clock;

function event(offset: number, content = 3000, view = 500) {
  return {
    nativeEvent: {
      contentOffset: { x: 0, y: offset },
      contentSize: { width: 400, height: content },
      layoutMeasurement: { width: 400, height: view },
    },
  } as any;
}

function scrollTo(handlers: ChartScrollHandlers, offsets: number[]) {
  for (const o of offsets) {
    clock += 16;
    handlers.onScroll?.(event(o));
  }
}

describe('useChartHeaderCollapse', () => {
  it('collapses on a scroll down past the threshold and opens on reset', () => {
    const { result } = renderHook(() => useChartHeaderCollapse(now));
    act(() => result.current.setGain(120));
    act(() => scrollTo(result.current.handlers, [0, 20, 40, 60, 80, 100]));
    expect(result.current.store.get()).toBe('collapsed');
    act(() => result.current.reset());
    expect(result.current.store.get()).toBe('expanded');
  });

  it('waits for the finger to lift', () => {
    const { result } = renderHook(() => useChartHeaderCollapse(now));
    act(() => result.current.setGain(120));
    act(() => result.current.handlers.onScrollBeginDrag?.(event(0)));
    act(() => scrollTo(result.current.handlers, [0, 40, 80, 120]));
    expect(result.current.store.get()).toBe('expanded');
    act(() => result.current.handlers.onScrollEndDrag?.(event(120)));
    expect(result.current.store.get()).toBe('collapsed');
  });

  it('expand() opens it (allergy marker)', () => {
    const { result } = renderHook(() => useChartHeaderCollapse(now));
    act(() => result.current.setGain(120));
    act(() => scrollTo(result.current.handlers, [0, 40, 80, 120]));
    expect(result.current.store.get()).toBe('collapsed');
    act(() => result.current.expand());
    expect(result.current.store.get()).toBe('expanded');
  });

  it('keeps the same handlers object across state changes (lists do not re-render)', () => {
    const { result } = renderHook(() => useChartHeaderCollapse(now));
    const first = result.current.handlers;
    act(() => result.current.setGain(120));
    act(() => scrollTo(result.current.handlers, [0, 40, 80, 120]));
    expect(result.current.handlers).toBe(first);
  });

  it('tells subscribers only when the state changes, not on every scroll event', () => {
    const { result } = renderHook(() => useChartHeaderCollapse(now));
    const listener = jest.fn();
    result.current.store.subscribe(listener);
    act(() => result.current.setGain(120));
    act(() => scrollTo(result.current.handlers, [0, 20, 40, 60, 80, 100, 120, 140, 160, 180]));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(result.current.store.get()).toBe('collapsed');
  });

  it('the chart itself does not re-render on scroll or on a state change', () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useChartHeaderCollapse(now);
    });
    const before = renders;
    act(() => result.current.setGain(120));
    act(() => scrollTo(result.current.handlers, [0, 40, 80, 120, 160]));
    act(() => result.current.expand());
    expect(renders).toBe(before);
  });
});

describe('useChartScrollHandlers', () => {
  const handlers: ChartScrollHandlers = { onScroll: jest.fn(), scrollEventThrottle: 16 };

  it('gives the chart handlers inside a chart', () => {
    const { result } = renderHook(() => useChartScrollHandlers(), {
      wrapper: ({ children }) => <ChartScrollProvider value={handlers}>{children}</ChartScrollProvider>,
    });
    expect(result.current).toBe(handlers);
  });

  it('gives nothing outside a chart', () => {
    const { result } = renderHook(() => useChartScrollHandlers());
    expect(result.current).toEqual({});
  });

  it('gives nothing inside a bottom sheet in the chart', () => {
    const { result } = renderHook(() => useChartScrollHandlers(), {
      wrapper: ({ children }) => (
        <ChartScrollProvider value={handlers}>
          <InsideBottomSheetContext.Provider value={true}>{children}</InsideBottomSheetContext.Provider>
        </ChartScrollProvider>
      ),
    });
    expect(result.current).toEqual({});
  });
});
