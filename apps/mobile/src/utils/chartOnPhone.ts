// apps/mobile/src/utils/chartOnPhone.ts
//
// Is the chart a screen shows on this phone? A phone holds only the charts its person may open
// (sync rules: `chart`; triage and admins hold all). A chart can arrive while its screen is open
// (a care team join or a 24-hour look that just started: seconds after the server has it) and
// can leave (the look ended, the person left the care team): the screen then says so and goes
// back instead of showing an empty or broken chart.

export type ChartOnPhone =
  /** The first read hasn't answered yet. */
  | 'checking'
  /** The phone holds the chart. */
  | 'here'
  /** Not here yet; it may be on its way (just granted). */
  | 'arriving'
  /** Still not here after a while. */
  | 'not-here'
  /** It was here and left while the screen was open. */
  | 'gone';

/** How long a just-opened chart may take to arrive before the screen says it isn't here. */
export const CHART_ARRIVAL_WAIT_MS = 20_000;
/** How long the "no longer have access" notice shows before the screen goes back. */
export const CHART_GONE_NOTICE_MS = 2_500;

export const CHART_GONE_MESSAGE = 'You no longer have access to this chart.';
export const CHART_ARRIVING_MESSAGE = 'Getting this chart…';
export const CHART_NOT_HERE_MESSAGE =
  "This chart isn't on this phone. It arrives with the next sync once you have access (join the care team or start a 24-hour look).";

export function chartOnPhoneState(input: {
  loading: boolean;
  held: boolean;
  wasHeld: boolean;
  waitedMs: number;
}): ChartOnPhone {
  if (input.held) return 'here';
  if (input.wasHeld) return 'gone';
  if (input.loading) return 'checking';
  return input.waitedMs < CHART_ARRIVAL_WAIT_MS ? 'arriving' : 'not-here';
}
