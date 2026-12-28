// Collapse rules of the patient chart header (design-system Phase 4b): thresholds, hysteresis,
// the finger rule, content moved by the header itself, and what may never collapse.
import {
  CHART_HEADER_RULES as R,
  canCollapse,
  clampOffset,
  forceState,
  onDragEnd,
  onDragStart,
  onScrollSample,
  startTracker,
  type CollapseTracker,
} from '../chartHeaderCollapse';

const GAIN = 120; // points the list gains when the header closes
const VIEW = 500; // list height with the header open
const LONG = 3000; // content height of a long list

let clock = 10_000;
/** Feed offsets as one coasting list (no finger), 16 ms apart. */
function scroll(t: CollapseTracker, offsets: number[], opts: { content?: number; view?: number } = {}) {
  let out = t;
  for (const offset of offsets) {
    clock += 16;
    out = onScrollSample(
      out,
      { offset, contentHeight: opts.content ?? LONG, viewportHeight: opts.view ?? VIEW, at: clock },
      GAIN,
    );
  }
  return out;
}
const range = (from: number, to: number, step = 8) => {
  const out: number[] = [];
  if (from <= to) for (let v = from; v <= to; v += step) out.push(v);
  else for (let v = from; v >= to; v -= step) out.push(v);
  return out;
};
/** Wait out the settle window after a change. */
const later = () => {
  clock += R.settleMs + 1;
};

describe('chart header collapse', () => {
  it('starts open', () => {
    expect(startTracker().shown).toBe('expanded');
  });

  it('stays open for small scrolls near the top', () => {
    const t = scroll(startTracker(), range(0, R.collapseAfter - 8, 4));
    expect(t.shown).toBe('expanded');
  });

  it('closes once past collapseAfter with a long enough downward run', () => {
    const t = scroll(startTracker(), range(0, R.collapseAfter + R.collapseDistance, 4));
    expect(t.shown).toBe('collapsed');
  });

  it('does not close for a short downward run deep in the list', () => {
    // Open at offset 800 (e.g. after the allergy marker), then a 16 pt nudge down.
    let t = scroll(startTracker(), [800]);
    t = forceState(t, 'expanded', clock);
    later();
    t = scroll(t, range(800, 800 + R.collapseDistance - 8, 4));
    expect(t.shown).toBe('expanded');
  });

  it('opens again after an upward run of revealDistance, not before (hysteresis)', () => {
    let t = scroll(startTracker(), range(0, 600, 10));
    expect(t.shown).toBe('collapsed');
    later();
    t = scroll(t, range(600, 600 - (R.revealDistance - 8), 4));
    expect(t.shown).toBe('collapsed');
    t = scroll(t, range(600 - (R.revealDistance - 8), 600 - R.revealDistance - 4, 4));
    expect(t.shown).toBe('expanded');
  });

  it('small back-and-forth jitter never toggles it', () => {
    let t = scroll(startTracker(), range(0, 600, 10));
    later();
    for (let i = 0; i < 20; i++) t = scroll(t, [600 - 20, 600]);
    expect(t.shown).toBe('collapsed');
  });

  it('opens on reaching the top, from any state', () => {
    let t = scroll(startTracker(), range(0, 600, 10));
    later();
    // A fast fling up: runs are long anyway, but the top must open it even with a reveal
    // distance larger than the whole list.
    t = scroll(t, [400, 200, 60, R.topZone]);
    expect(t.shown).toBe('expanded');
  });

  it('holds what is shown while a finger is down and applies it on lift', () => {
    let t = onDragStart(startTracker());
    t = scroll(t, range(0, 300, 10));
    expect(t.wanted).toBe('collapsed');
    expect(t.shown).toBe('expanded');
    t = onDragEnd(t, clock);
    expect(t.shown).toBe('collapsed');
  });

  it('a wish that is taken back before the lift changes nothing', () => {
    let t = onDragStart(startTracker());
    t = scroll(t, range(0, 300, 10));
    t = scroll(t, range(300, 0, 10));
    t = onDragEnd(t, clock);
    expect(t.shown).toBe('expanded');
  });

  it('a list too short to stay scrolled when collapsed never collapses (no bounce loop)', () => {
    // Range when open: 650 - 500 = 150; closing gives 120, leaving 30 < collapseAfter.
    const t = scroll(startTracker(), range(0, 150, 5), { content: 650 });
    expect(t.shown).toBe('expanded');
    expect(canCollapse({ contentHeight: 650, viewportHeight: VIEW }, GAIN, 'expanded')).toBe(false);
    expect(canCollapse({ contentHeight: 800, viewportHeight: VIEW }, GAIN, 'expanded')).toBe(true);
  });

  it('never collapses when there is nothing to gain (header not measured yet)', () => {
    expect(canCollapse({ contentHeight: LONG, viewportHeight: VIEW }, 0, 'expanded')).toBe(false);
  });

  it('the list growing under a collapse (clamped offset at the end) is not read as scrolling up', () => {
    // At the very end of the list (max offset 2500), the header closes: the list grows by
    // GAIN and the offset is clamped to 2380 in one step. That must not open it again.
    let t = scroll(startTracker(), range(2300, 2500, 10));
    expect(t.shown).toBe('collapsed');
    later();
    t = scroll(t, [2380], { view: VIEW + GAIN });
    expect(t.shown).toBe('collapsed');
    t = scroll(t, [2380, 2380], { view: VIEW + GAIN });
    expect(t.shown).toBe('collapsed');
  });

  it('samples inside the settle window only re-anchor', () => {
    let t = scroll(startTracker(), range(100, 160, 10));
    expect(t.shown).toBe('collapsed');
    // Right after the change (animation running) a 70 pt upward move is not a reveal.
    t = scroll(t, [90]);
    expect(t.shown).toBe('collapsed');
    // Afterwards the same move is one.
    later();
    t = scroll(t, [20]);
    expect(t.shown).toBe('expanded');
  });

  it('rubber-band overscroll at the bottom is not an upward run', () => {
    let t = scroll(startTracker(), range(0, 2500, 50));
    later();
    // iOS bounce past the end (max 2500 with the header collapsed: 3000 - 620 = 2380).
    t = scroll(t, [2380, 2450, 2480, 2440, 2380], { view: VIEW + GAIN });
    expect(t.shown).toBe('collapsed');
  });

  it('clampOffset keeps offsets inside the scroll range', () => {
    expect(clampOffset({ offset: -40, contentHeight: 1000, viewportHeight: 500 })).toBe(0);
    expect(clampOffset({ offset: 700, contentHeight: 1000, viewportHeight: 500 })).toBe(500);
    expect(clampOffset({ offset: 10, contentHeight: 300, viewportHeight: 500 })).toBe(0);
  });

  it('forceState opens it and the next short scroll does not undo it', () => {
    let t = scroll(startTracker(), range(0, 600, 10));
    later();
    t = forceState(t, 'expanded', clock);
    expect(t.shown).toBe('expanded');
    later();
    t = scroll(t, [610, 620]);
    expect(t.shown).toBe('expanded');
    t = scroll(t, range(620, 700, 10));
    expect(t.shown).toBe('collapsed');
  });

  it('an inverted list (messages) follows the same offsets: away from the newest collapses', () => {
    // offset 0 = newest message at the bottom; reading back increases the offset.
    let t = scroll(startTracker(), range(0, 400, 10));
    expect(t.shown).toBe('collapsed');
    later();
    t = scroll(t, range(400, 0, 25));
    expect(t.shown).toBe('expanded');
  });
});
