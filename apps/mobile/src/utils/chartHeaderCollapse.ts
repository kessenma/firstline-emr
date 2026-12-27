// apps/mobile/src/utils/chartHeaderCollapse.ts
// When the patient chart's header shrinks to one compact row and when it opens again
// (design-system Phase 4b). Pure: the chart feeds it scroll samples and drag events from
// whichever tab list is on screen and draws the state it answers.
//
// Rules:
// - Near the top of the content the header is always open.
// - It closes once the content has gone down past `collapseAfter` and the current downward
//   run is at least `collapseDistance` long; it opens again after an upward run of
//   `revealDistance` (a little scroll up) or on reaching the top.
// - The two distances and the top zone are the hysteresis: small back-and-forth movements
//   never toggle it.
// - It never closes when the content would then fit (or nearly fit) on screen: the list would
//   snap back to the top and open the header again, over and over.
// - While a finger is on the content the state it wants is only noted; it is shown when the
//   finger lifts (or right away while the list coasts), so the content never moves under the
//   finger.
// - A change of the list's height (the header itself opening or closing) and the first
//   moments after a change move the content without the person scrolling: those samples
//   re-anchor the run instead of counting as scrolling.

export type ChartHeaderState = 'expanded' | 'collapsed';

export interface CollapseRules {
  /** Within this many points of the top the header is always open. */
  topZone: number;
  /** The content must be at least this far down before the header may close. */
  collapseAfter: number;
  /** Length of a downward run that closes the header. */
  collapseDistance: number;
  /** Length of an upward run that opens it again. */
  revealDistance: number;
  /** Samples this soon after a shown change only re-anchor (the change moves the content). */
  settleMs: number;
}

export const CHART_HEADER_RULES: CollapseRules = {
  topZone: 8,
  collapseAfter: 48,
  collapseDistance: 24,
  revealDistance: 48,
  settleMs: 350,
};

/** One scroll event from a list (contentOffset.y, contentSize.height, layoutMeasurement.height). */
export interface ScrollSample {
  offset: number;
  contentHeight: number;
  viewportHeight: number;
  /** ms timestamp (Date.now() in the app; given by tests). */
  at: number;
}

export interface CollapseTracker {
  /** What the header shows. */
  shown: ChartHeaderState;
  /** What the scrolling asks for (shown once no finger is on the content). */
  wanted: ChartHeaderState;
  dragging: boolean;
  /** Where the current run (same direction) started, in clamped offsets. */
  runStart: number;
  lastOffset: number | null;
  lastViewport: number | null;
  direction: 'down' | 'up' | null;
  /** When `shown` last changed (ms), for the settle window. */
  changedAt: number;
}

export function startTracker(state: ChartHeaderState = 'expanded'): CollapseTracker {
  return {
    shown: state,
    wanted: state,
    dragging: false,
    runStart: 0,
    lastOffset: null,
    lastViewport: null,
    direction: null,
    changedAt: Number.NEGATIVE_INFINITY,
  };
}

/** Offsets outside the scroll range (iOS rubber-band at either end) count as the end itself. */
export function clampOffset(sample: Pick<ScrollSample, 'offset' | 'contentHeight' | 'viewportHeight'>): number {
  const max = Math.max(0, sample.contentHeight - sample.viewportHeight);
  return Math.min(Math.max(sample.offset, 0), max);
}

/**
 * Whether closing the header (which makes the list `gain` points taller) still leaves the
 * content scrolled past the point where it may close; if not, closing would bounce it open.
 */
export function canCollapse(
  sample: Pick<ScrollSample, 'contentHeight' | 'viewportHeight'>,
  gain: number,
  shown: ChartHeaderState,
  rules: CollapseRules = CHART_HEADER_RULES,
): boolean {
  if (gain <= 0) return false;
  // While collapsed the list is already `gain` taller; compare against the open height.
  const openViewport = shown === 'collapsed' ? sample.viewportHeight - gain : sample.viewportHeight;
  const rangeWhenCollapsed = sample.contentHeight - (openViewport + gain);
  return rangeWhenCollapsed > rules.collapseAfter;
}

function show(t: CollapseTracker, at: number): CollapseTracker {
  if (t.dragging || t.wanted === t.shown) return t;
  return { ...t, shown: t.wanted, changedAt: at };
}

/** A scroll event. `gain` = how many points closing the header gives the list. */
export function onScrollSample(
  t: CollapseTracker,
  sample: ScrollSample,
  gain: number,
  rules: CollapseRules = CHART_HEADER_RULES,
): CollapseTracker {
  const offset = clampOffset(sample);
  const viewportChanged =
    t.lastViewport !== null && Math.abs(sample.viewportHeight - t.lastViewport) > 0.5;
  const settling = sample.at - t.changedAt < rules.settleMs;
  if (t.lastOffset === null || viewportChanged || settling) {
    // Not the person scrolling: start a fresh run here. The top still opens the header.
    const wanted = offset <= rules.topZone ? 'expanded' : t.wanted;
    return show(
      { ...t, wanted, runStart: offset, lastOffset: offset, lastViewport: sample.viewportHeight, direction: null },
      sample.at,
    );
  }

  const delta = offset - t.lastOffset;
  let { direction, runStart } = t;
  if (delta > 0 && direction !== 'down') {
    direction = 'down';
    runStart = t.lastOffset;
  } else if (delta < 0 && direction !== 'up') {
    direction = 'up';
    runStart = t.lastOffset;
  }

  let wanted = t.wanted;
  if (offset <= rules.topZone) {
    wanted = 'expanded';
  } else if (
    direction === 'down' &&
    offset >= rules.collapseAfter &&
    offset - runStart >= rules.collapseDistance &&
    canCollapse(sample, gain, t.shown, rules)
  ) {
    wanted = 'collapsed';
  } else if (direction === 'up' && runStart - offset >= rules.revealDistance) {
    wanted = 'expanded';
  }

  return show(
    { ...t, wanted, direction, runStart, lastOffset: offset, lastViewport: sample.viewportHeight },
    sample.at,
  );
}

/** A finger went down on the content: hold what is shown until it lifts. */
export function onDragStart(t: CollapseTracker): CollapseTracker {
  return { ...t, dragging: true };
}

/** The finger lifted: show what the scrolling asked for (the list may still coast). */
export function onDragEnd(t: CollapseTracker, at: number): CollapseTracker {
  return show({ ...t, dragging: false }, at);
}

/**
 * Set the state from outside the scrolling (the allergy marker opens the header, a new tab
 * starts open). Starts a fresh run, so the next samples don't undo it at once.
 */
export function forceState(t: CollapseTracker, state: ChartHeaderState, at: number): CollapseTracker {
  return {
    ...t,
    shown: state,
    wanted: state,
    direction: null,
    runStart: t.lastOffset ?? 0,
    changedAt: state === t.shown ? t.changedAt : at,
  };
}
