// apps/mobile/src/components/patient-chart/chart-header/chartScroll.tsx
// The patient chart's tab lists tell the chart how they scroll, so its header can shrink to one
// compact row (design-system Phase 4b). The chart owns the state (`useChartHeaderCollapse`);
// each tab's main list spreads `useChartScrollHandlers()` into its scroll view. Outside a chart,
// or inside a bottom sheet (dashboard drill-downs), the hook gives nothing and lists scroll as
// before.
//
// No animation library here on purpose: list components import this, and jest suites that
// render them must not need Reanimated.

import React, { useCallback, useContext, useMemo, useRef, useSyncExternalStore } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useInsideBottomSheet } from '../../insideBottomSheet';
import {
  forceState,
  onDragEnd,
  onDragStart,
  onScrollSample,
  startTracker,
  type ChartHeaderState,
  type CollapseTracker,
} from '../../../utils/chartHeaderCollapse';

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

export interface ChartScrollHandlers {
  onScroll?: (e: ScrollEvent) => void;
  onScrollBeginDrag?: (e: ScrollEvent) => void;
  onScrollEndDrag?: (e: ScrollEvent) => void;
  onMomentumScrollEnd?: (e: ScrollEvent) => void;
  scrollEventThrottle?: number;
}

const NONE: ChartScrollHandlers = {};

const ChartScrollContext = React.createContext<ChartScrollHandlers | null>(null);

export const ChartScrollProvider = ChartScrollContext.Provider;

/** Spread into a chart tab's main vertical list. Empty outside a chart and inside sheets. */
export function useChartScrollHandlers(): ChartScrollHandlers {
  const handlers = useContext(ChartScrollContext);
  const inSheet = useInsideBottomSheet();
  return handlers && !inSheet ? handlers : NONE;
}

/**
 * The header state lives outside React state so a change re-renders only the header that
 * subscribes to it, not the whole chart with its tab content (scroll events arrive 60 times a
 * second; a chart-wide render per event would lag the scrolling).
 */
export interface ChartHeaderStore {
  get: () => ChartHeaderState;
  subscribe: (listener: () => void) => () => void;
}

/** The header's current state, re-rendering only the caller when it changes. */
export function useChartHeaderShown(store: ChartHeaderStore): ChartHeaderState {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

export interface ChartHeaderCollapse {
  store: ChartHeaderStore;
  handlers: ChartScrollHandlers;
  /** How many points the list gains when the header closes (measured by the header). */
  setGain: (gain: number) => void;
  /** Open the header (allergy marker, compact row tap). */
  expand: () => void;
  /** A different list is on screen (tab or chart view changed): start open. */
  reset: () => void;
}

export function useChartHeaderCollapse(now: () => number = Date.now): ChartHeaderCollapse {
  const tracker = useRef<CollapseTracker>(startTracker());
  const gain = useRef(0);
  const listeners = useRef(new Set<() => void>());
  const shown = useRef<ChartHeaderState>('expanded');

  const store = useMemo<ChartHeaderStore>(
    () => ({
      get: () => shown.current,
      subscribe: (listener) => {
        listeners.current.add(listener);
        return () => {
          listeners.current.delete(listener);
        };
      },
    }),
    [],
  );

  const commit = useCallback((next: CollapseTracker) => {
    tracker.current = next;
    if (next.shown !== shown.current) {
      shown.current = next.shown;
      listeners.current.forEach((listener) => listener());
    }
  }, []);

  const handlers = useMemo<ChartScrollHandlers>(
    () => ({
      scrollEventThrottle: 16,
      onScroll: (e) => {
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        commit(
          onScrollSample(
            tracker.current,
            {
              offset: contentOffset.y,
              contentHeight: contentSize.height,
              viewportHeight: layoutMeasurement.height,
              at: now(),
            },
            gain.current,
          ),
        );
      },
      onScrollBeginDrag: () => commit(onDragStart(tracker.current)),
      onScrollEndDrag: () => commit(onDragEnd(tracker.current, now())),
      onMomentumScrollEnd: () => commit(onDragEnd(tracker.current, now())),
    }),
    [commit, now],
  );

  const setGain = useCallback((g: number) => {
    gain.current = g;
  }, []);

  const expand = useCallback(() => {
    commit(forceState(tracker.current, 'expanded', now()));
  }, [commit, now]);

  const reset = useCallback(() => {
    commit({ ...startTracker('expanded'), changedAt: now() });
  }, [commit, now]);

  return { store, handlers, setGain, expand, reset };
}
