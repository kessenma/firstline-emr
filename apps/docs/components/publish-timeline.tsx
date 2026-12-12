/**
 * <PublishTimeline>: the waits before an app is live, as a track with a dot travelling along it.
 *
 *   <PublishTimeline total="About a month" steps={[{ title: "EIN", wait: "Same day", weight: 1 }, …]} />
 *
 * Same visual language as the marketing site's role cards: teal dots drifting across a quiet line.
 * Segment widths follow `weight` (rough days), with a floor so short steps still have room for a
 * label. Pure CSS (server component); with reduced motion the dot is hidden and every step shows
 * as done. Wide screens get a horizontal track, phones a vertical one.
 */
type Step = { title: string; wait: string; weight: number };

const MIN_WEIGHT = 3;
const CYCLE_S = 14;
const HOLD = 2.5; // % of the cycle the dot rests at each milestone
const TAIL = 8; // % of the cycle at the end before it restarts

/** Cumulative positions (0–100) of each milestone, start included. */
function milestones(weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const out = [0];
  for (const w of weights) out.push(out[out.length - 1] + (w / sum) * 100);
  out[out.length - 1] = 100;
  return out;
}

/** Time (0–100) the dot reaches each milestone, and leaves it. */
function schedule(pos: number[]) {
  const travel = 100 - TAIL - HOLD * (pos.length - 1);
  const arrive: number[] = [0];
  const leave: number[] = [HOLD];
  for (let i = 1; i < pos.length; i++) {
    const t = leave[i - 1] + ((pos[i] - pos[i - 1]) / 100) * travel;
    arrive.push(t);
    leave.push(t + HOLD);
  }
  return { arrive, leave };
}

const pct = (n: number) => `${n.toFixed(2)}%`;

function keyframes(name: string, prop: "left" | "top", pos: number[]) {
  const { arrive, leave } = schedule(pos);
  const frames = pos
    .map((p, i) => `${pct(arrive[i])},${pct(Math.min(leave[i], 100 - TAIL))}{${prop}:${pct(p)}}`)
    .join("");
  const fill = pos
    .map((p, i) => `${pct(arrive[i])},${pct(Math.min(leave[i], 100 - TAIL))}{transform:scale${prop === "left" ? "X" : "Y"}(${(p / 100).toFixed(4)})}`)
    .join("");
  const nodes = pos
    .map(
      (_, i) =>
        `@keyframes ${name}-n${i}{0%,${pct(Math.max(arrive[i] - 0.01, 0))}{background:var(--color-fd-background);border-color:var(--color-fd-border)}${pct(arrive[i])},${pct(100 - TAIL / 2)}{background:var(--color-fd-primary);border-color:var(--color-fd-primary)}100%{background:var(--color-fd-background);border-color:var(--color-fd-border)}}`,
    )
    .join("");
  return (
    `@keyframes ${name}-dot{0%{opacity:0}1%{opacity:1}${frames}${pct(100 - TAIL / 2)}{opacity:1}100%{${prop}:100%;opacity:0}}` +
    `@keyframes ${name}-fill{${fill}${pct(100 - TAIL / 2)}{opacity:1}100%{transform:scale${prop === "left" ? "X" : "Y"}(1);opacity:0}}` +
    nodes
  );
}

const anim = (name: string) => `${name} ${CYCLE_S}s linear infinite`;

export function PublishTimeline({ steps, total }: { steps: Step[]; total?: string }) {
  const h = milestones(steps.map((s) => Math.max(s.weight, MIN_WEIGHT)));
  const v = milestones(steps.map(() => 1));
  const css =
    keyframes("fl-pt-h", "left", h) +
    keyframes("fl-pt-v", "top", v) +
    `@media (prefers-reduced-motion: reduce){.fl-pt [data-anim]{animation:none!important}.fl-pt [data-dot]{display:none}.fl-pt [data-fill]{transform:none!important}.fl-pt [data-node]{background:var(--color-fd-primary)!important;border-color:var(--color-fd-primary)!important}}`;

  const node = "absolute size-3 rounded-full border-2 -translate-x-1/2 -translate-y-1/2";
  const dot = "absolute size-3.5 rounded-full bg-fd-primary -translate-x-1/2 -translate-y-1/2 shadow-[0_0_0_4px_color-mix(in_oklab,var(--color-fd-primary)_20%,transparent)]";

  return (
    <figure className="fl-pt not-prose my-6 rounded-xl border bg-fd-card px-5 py-6">
      <style>{css}</style>

      {/* Wide screens: horizontal track, labels alternate above and below */}
      <div className="relative hidden h-44 md:block" aria-hidden="true">
        <div className="absolute inset-x-0 top-1/2 h-px bg-fd-border" />
        <div
          data-anim
          data-fill
          className="absolute inset-x-0 top-1/2 h-px origin-left bg-fd-primary"
          style={{ animation: anim("fl-pt-h-fill") }}
        />
        {h.map((p, i) => (
          <div
            key={i}
            data-anim
            data-node
            className={`${node} top-1/2`}
            style={{ left: pct(p), animation: anim(`fl-pt-h-n${i}`) }}
          />
        ))}
        <div data-anim data-dot className={`${dot} top-1/2`} style={{ animation: anim("fl-pt-h-dot") }} />
        {steps.map((s, i) => {
          const center = (h[i] + h[i + 1]) / 2;
          const above = i % 2 === 0;
          const last = i === steps.length - 1;
          return (
            <div
              key={s.title}
              className={`absolute w-32 text-xs leading-snug ${last ? "right-0 text-right" : "-translate-x-1/2 text-center"} ${above ? "bottom-[calc(50%+14px)]" : "top-[calc(50%+14px)]"}`}
              style={last ? undefined : { left: pct(center) }}
            >
              <div className="font-medium text-fd-foreground">{s.title}</div>
              <div className="text-fd-muted-foreground">{s.wait}</div>
            </div>
          );
        })}
      </div>

      {/* Phones: vertical track */}
      <div className="relative ml-2 md:hidden" aria-hidden="true">
        <div className="absolute inset-y-0 left-0 w-px bg-fd-border" />
        <div
          data-anim
          data-fill
          className="absolute inset-y-0 left-0 w-px origin-top bg-fd-primary"
          style={{ animation: anim("fl-pt-v-fill") }}
        />
        {v.map((p, i) => (
          <div
            key={i}
            data-anim
            data-node
            className={`${node} left-0`}
            style={{ top: pct(p), animation: anim(`fl-pt-v-n${i}`) }}
          />
        ))}
        <div data-anim data-dot className={`${dot} left-0`} style={{ animation: anim("fl-pt-v-dot") }} />
        {steps.map((s) => (
          <div key={s.title} className="flex h-16 flex-col justify-center pl-6 text-sm leading-snug">
            <div className="font-medium text-fd-foreground">{s.title}</div>
            <div className="text-fd-muted-foreground">{s.wait}</div>
          </div>
        ))}
      </div>

      {/* For screen readers and text-only readers */}
      <ol className="sr-only">
        {steps.map((s) => (
          <li key={s.title}>
            {s.title}: {s.wait}
          </li>
        ))}
      </ol>

      {total && (
        <figcaption className="mt-4 flex items-center justify-end gap-2 text-xs text-fd-muted-foreground">
          {steps.length} steps, one after another
          <span className="text-fd-border">·</span>
          <span className="font-medium text-fd-foreground">{total}</span>
        </figcaption>
      )}
    </figure>
  );
}
