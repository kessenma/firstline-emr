// packages/shared/src/my-cases/explainPlan.ts
//
// "Explain this plan" without a model (docs/features/medgemma/explain-plan.md): one fixed
// sentence built from what Suggest a plan already says on each case and each patient it left
// waiting, e.g. "Youngest first in each room; Pediatric Orthopedics cases spread over 3 days;
// 1 left waiting: no Spine surgeon on this mission." MedGemma's richer version stays greyed
// out until the model is set up.

import type { SuggestPlacement, SuggestMiss, SuggestPatient, SuggestSettings } from './suggest';

export interface ExplainPlanInput {
  placements: readonly Pick<SuggestPlacement, 'patientId' | 'day' | 'reasons' | 'people'>[];
  misses: readonly SuggestMiss[];
  patients: readonly Pick<SuggestPatient, 'id' | 'specialties'>[];
  packing: SuggestSettings['packing'];
}

/** At most this many specialties are named in the sentence. */
export const EXPLAIN_SPECIALTIES = 2;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lowerFirst = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1) : s);

/** The plan in one sentence; empty when nothing was placed and nobody was left. */
export function explainPlan(input: ExplainPlanInput): string {
  const { placements, misses } = input;
  const parts: string[] = [];
  const has = (pred: (r: string) => boolean) => placements.filter((p) => p.reasons.some(pred)).length;

  // Order inside each room.
  if (has((r) => r === 'Youngest first') > 0) parts.push('Youngest first in each room');
  if (has((r) => r.startsWith('Day 1, first case')) > 0) parts.push('day 1 opens with an older, larger child');

  // Urgent and complex cases.
  const urgent = has((r) => r.endsWith(': first day with time'));
  if (urgent > 0) parts.push(`${plural(urgent, 'urgent case')} on the first day with time`);
  const complex = has((r) => r.startsWith('Complex case'));
  if (complex > 0) parts.push(`${plural(complex, 'complex case')} early in the trip`);

  // How each specialty is laid over the days (the biggest ones, two cases or more).
  const specialtyOf = new Map(input.patients.map((p) => [p.id, p.specialties?.[0]?.trim() || null]));
  const days = new Map<string, { cases: number; days: Set<string> }>();
  for (const p of placements) {
    const sp = specialtyOf.get(p.patientId);
    if (!sp) continue;
    const e = days.get(sp) ?? { cases: 0, days: new Set<string>() };
    e.cases += 1;
    e.days.add(p.day);
    days.set(sp, e);
  }
  const big = [...days.entries()]
    .filter(([, e]) => e.cases >= 2)
    .sort((a, b) => b[1].cases - a[1].cases || a[0].localeCompare(b[0]))
    .slice(0, EXPLAIN_SPECIALTIES);
  for (const [sp, e] of big) {
    if (e.days.size === 1) parts.push(`${sp} cases on one day`);
    else parts.push(`${sp} cases ${input.packing === 'fill' ? 'from the first days, over' : 'spread over'} ${e.days.size} days`);
  }

  // Surgeons the plan could not name.
  const open = has((r) => /surgeon left open|: left open$/i.test(r) && !/anesthesia|assistant/i.test(r));
  if (open > 0) parts.push(`${plural(open, 'case')} with the surgeon left open`);

  // Who waits, and the commonest reason.
  if (misses.length > 0) {
    const counts = new Map<string, number>();
    for (const m of misses) counts.set(m.reason, (counts.get(m.reason) ?? 0) + 1);
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const [top, n] = ranked[0]!;
    const why = ranked.length === 1 ? lowerFirst(top) : `${n} ${lowerFirst(top)}, ${misses.length - n} other reasons`;
    parts.push(`${misses.length} left waiting: ${why}`);
  }

  if (parts.length === 0) return placements.length > 0 ? `${plural(placements.length, 'case')} placed.` : '';
  const sentence = parts.join('; ');
  return `${sentence[0]!.toUpperCase()}${sentence.slice(1)}.`;
}
