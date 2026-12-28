// apps/mobile/src/components/patient-chart/chart-header/CollapsingChartHeader.tsx
// The frame that switches the chart header between its open form and one compact row
// (design-system Phase 4b). Both forms are drawn; the frame's height moves between their
// measured heights on the UI thread (Reanimated) while they cross-fade. With Reduce Motion on
// the frame switches at once.
//
// Only the form on show is reachable: the other one takes no touches and is hidden from screen
// readers, so nothing is announced twice.

import React, { useEffect, useState } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { ChartHeaderState } from '../../../utils/chartHeaderCollapse';
import { useChartHeaderShown, type ChartHeaderStore } from './chartScroll';

/** Long enough to follow, short enough not to hold up reading (iOS bar animations ~0.25 s). */
export const CHART_HEADER_ANIMATION_MS = 220;

interface CollapsingChartHeaderProps {
  state: ChartHeaderState;
  reduceMotion: boolean;
  /** The open header: name, record number, age and sex, allergies, banners. */
  expanded: React.ReactNode;
  /** One row: back, name, age and sex, allergy marker. Needs its own opaque background. */
  compact: React.ReactNode;
  /** Points the content below gains when the header closes (open minus compact height). */
  onGainChange?: (gain: number) => void;
}

export const CollapsingChartHeader: React.FC<CollapsingChartHeaderProps> = ({
  state,
  reduceMotion,
  expanded,
  compact,
  onGainChange,
}) => {
  const collapsed = state === 'collapsed';
  const progress = useSharedValue(collapsed ? 1 : 0);
  const [openHeight, setOpenHeight] = useState(0);
  const [compactHeight, setCompactHeight] = useState(0);

  useEffect(() => {
    const target = collapsed ? 1 : 0;
    progress.value = reduceMotion
      ? target
      : withTiming(target, { duration: CHART_HEADER_ANIMATION_MS, easing: Easing.out(Easing.cubic) });
  }, [collapsed, reduceMotion, progress]);

  useEffect(() => {
    onGainChange?.(openHeight > 0 && compactHeight > 0 ? Math.max(0, openHeight - compactHeight) : 0);
  }, [openHeight, compactHeight, onGainChange]);

  const frameStyle = useAnimatedStyle(() => {
    // Until both forms are measured the frame takes the open form's own height.
    if (openHeight <= 0 || compactHeight <= 0) return {};
    return { height: openHeight + (compactHeight - openHeight) * progress.value };
  }, [openHeight, compactHeight]);
  // The open form fades out over the first part of the move, so its text is gone before the
  // frame clips it.
  const openStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - progress.value * 1.6) }));
  const compactStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  const onOpenLayout = (e: LayoutChangeEvent) => setOpenHeight(Math.round(e.nativeEvent.layout.height));
  const onCompactLayout = (e: LayoutChangeEvent) =>
    setCompactHeight(Math.round(e.nativeEvent.layout.height));

  return (
    <Animated.View style={[styles.frame, frameStyle]} testID="chart-header-frame">
      <Animated.View
        style={openStyle}
        onLayout={onOpenLayout}
        pointerEvents={collapsed ? 'none' : 'auto'}
        accessibilityElementsHidden={collapsed}
        importantForAccessibility={collapsed ? 'no-hide-descendants' : 'auto'}
        testID="chart-header-open"
      >
        {expanded}
      </Animated.View>
      <Animated.View
        style={[styles.compact, compactStyle]}
        onLayout={onCompactLayout}
        pointerEvents={collapsed ? 'auto' : 'none'}
        accessibilityElementsHidden={!collapsed}
        importantForAccessibility={collapsed ? 'auto' : 'no-hide-descendants'}
        testID="chart-header-compact"
      >
        {compact}
      </Animated.View>
    </Animated.View>
  );
};

/** The frame following the chart's header store (re-renders only itself on a change). */
export const ConnectedChartHeader: React.FC<
  Omit<CollapsingChartHeaderProps, 'state'> & { store: ChartHeaderStore }
> = ({ store, ...props }) => <CollapsingChartHeader state={useChartHeaderShown(store)} {...props} />;

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
  },
  compact: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
