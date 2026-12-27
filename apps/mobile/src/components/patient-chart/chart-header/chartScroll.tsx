// apps/mobile/src/components/patient-chart/chart-header/chartScroll.tsx
// The patient chart's tab lists tell the chart how they scroll, so its header can shrink to one
// compact row (design-system Phase 4b). The chart owns the state (`useChartHeaderCollapse`);
// each tab's main list spreads `useChartScrollHandlers()` into its scroll view. Outside a chart,
// or inside a bottom sheet (dashboard drill-downs), the hook gives nothing and lists scroll as
// before.
//
// No animation library here on purpose: list components import this, and jest suites that
// render them must not need Reanimated.

import React, { useCallback, useContext, useMemo, useRef, useState } from 'react';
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

export interface ChartHeaderCollapse {
  shown: ChartHeaderState;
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
  const [shown, setShown] = useState<ChartHeaderState>('expanded');

  const commit = useCallback((next: CollapseTracker) => {
    tracker.current = next;
    setShown((prev) => (prev === next.shown ? prev : next.shown));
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

  return { shown, handlers, setGain, expand, reset };
}
