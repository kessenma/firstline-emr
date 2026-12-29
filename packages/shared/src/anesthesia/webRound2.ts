// packages/shared/src/anesthesia/webRound2.ts
// What round 2 adds to a case prepared for reading (webRecord.ts, plan F19): its drips, where the
// patient went and who took over, and the short case. The web chart's case view, the printed
// page and the lines of the record's entries all read what this file returns. Pure.
//
// NOTHING HERE WORKS OUT A DOSE, A RATE OR A TOTAL. A rate is written as typed, in its unit as
// typed. A drip's total is the one a person entered, with whether they typed it or took the
// figure the charting screen showed; a drip without one says so and is never filled in. How long
// a rate ran is the time between two charted entries. Nothing is compared with anything.
import { leadLabelOf, type MarkerOfPerson } from '../my-cases/missionRoleLabels';
import type { SurgicalCaseRow } from './api';
import { entryTimeLabel, formatClock, formatMinutes, toMs } from './clock';
import { active, byHappened } from './entries';
import type { CaseHandoff } from './handoffs';
import { infusionsOf, numberAsTyped, type CaseInfusionStep, type InfusionTotalSource } from './infusions';
import { shortCaseKindLabel } from './shortCase';
import { stepTimes } from './steps';
import { drugId } from './totals';
import type { CaseDose, CaseRecord } from './types';

// --- Words ---

/** How a stop's total came to be, in one word after the total: "120 mg (typed)". */
export const TOTAL_SOURCE_WORDS: Readonly<Record<InfusionTotalSource, string>> = { typed: 'typed', taken: 'taken' };
/** What the two words mean, under any list that shows them. */
export const DRIP_TOTAL_KEY_LINE =
  'A drip\'s total is the one a person entered. typed: they typed it. taken: they took the figure the charting screen showed. No total is worked out here.';
export const DRIP_NO_TOTAL = 'No total entered';
export const DRIP_NOT_STOPPED = 'Not stopped in this record';
export const DRIP_NO_START = 'Start not on the record';
export const NOBODY_TOOK_OVER = 'Nobody is named as taking over.';

/** "5 ml/h": a rate exactly as typed, in its unit as typed. */
export function rateText(step: Pick<CaseInfusionStep, 'rate' | 'rateUnit'>): string {
  return `${numberAsTyped(step.rate)} ${(step.rateUnit ?? '').trim()}`.trim();
}

/** "120 mg (typed)", or "No total entered" for a stop without one. */
export function dripTotalText(stop: Pick<CaseInfusionStep, 'total' | 'totalUnit' | 'totalSource'>): string {
  if (stop.total === null) return DRIP_NO_TOTAL;
  const source = stop.totalSource ? ` (${TOTAL_SOURCE_WORDS[stop.totalSource] ?? stop.totalSource})` : '';
  return `${numberAsTyped(stop.total)} ${(stop.totalUnit ?? '').trim()}`.trim() + source;
}

/** Strength and route as typed: "10 mg/mL · IV". */
function dripDetail(step: Pick<CaseInfusionStep, 'strength' | 'route'>): string {
  return [step.strength?.trim() ? `strength ${step.strength.trim()}` : '', step.route?.trim() ?? ''].filter(Boolean).join(' · ');
}

/** One entry of a drip as a line of the record: "Drip started: Ketamine 5 ml/h · IV". */
export function infusionStepLine(step: CaseInfusionStep): string {
  const drug = step.drug.trim();
  if (step.step === 'stop') return `Drip stopped: ${drug} · ${step.total === null ? DRIP_NO_TOTAL.toLowerCase() : `total ${dripTotalText(step)}`}`;
  const detail = dripDetail(step);
  const head = step.step === 'start' ? 'Drip started' : 'Drip rate changed';
  return `${head}: ${drug} ${rateText(step)}${detail ? ` · ${detail}` : ''}`;
}

// --- Drips ---

export interface InfusionRateLine {
  id: string;
  /** "14:10", or "14:10, typed 14:31". */
  time: string;
  /** The start of the drip, or a change of its rate. */
  what: 'start' | 'rate';
  /** "5 ml/h", as typed. */
  rate: string;
  /** How long this rate ran, to the next change or the stop: "25 min". Null while no later entry ends it. */
  ranFor: string | null;
  by: string;
}

export interface InfusionStopLine {
  id: string;
  time: string;
  /** "120 mg (typed)" or "No total entered". */
  total: string;
  by: string;
}

/** One drip, put together from its entries that count. A struck entry is in the entries list, struck. */
export interface InfusionLine {
  id: string;
  drug: string;
  /** Strength and route of the start, as typed; '' when neither was typed. */
  detail: string;
  /** The start and each change of rate, oldest first. */
  rates: InfusionRateLine[];
  stops: InfusionStopLine[];
  /** "Stopped 15:10", "Stopped twice: 15:10 and 15:14", or "Not stopped in this record". */
  stopped: string;
  /** Set when the drip's start has not reached the record. */
  startNote: string | null;
  running: boolean;
}

export function infusionLines(steps: readonly CaseInfusionStep[]): InfusionLine[] {
  return infusionsOf(steps).map((drip) => {
    const rated = [...(drip.start ? [drip.start] : []), ...drip.rates];
    const firstStop = toMs(drip.stops[0]?.happenedAt);
    const rates: InfusionRateLine[] = rated.map((s, i) => {
      const from = toMs(s.happenedAt);
      const until = i + 1 < rated.length ? toMs(rated[i + 1].happenedAt) : firstStop;
      return {
        id: s.id,
        time: entryTimeLabel(s.happenedAt, s.enteredAt),
        what: s.step === 'start' ? 'start' : 'rate',
        rate: rateText(s),
        ranFor: from !== null && until !== null && until >= from ? formatMinutes(until - from) : null,
        by: s.authorName,
      };
    });
    const stops: InfusionStopLine[] = drip.stops.map((s) => ({
      id: s.id,
      time: entryTimeLabel(s.happenedAt, s.enteredAt),
      total: dripTotalText(s),
      by: s.authorName,
    }));
    const stopped =
      stops.length === 0
        ? DRIP_NOT_STOPPED
        : stops.length === 1
          ? `Stopped ${stops[0].time}`
          : `Stopped twice: ${stops.map((s) => s.time).join(' and ')}`;
    return {
      id: drip.infusionId,
      drug: drip.drug.trim(),
      detail: drip.start ? dripDetail(drip.start) : '',
      rates,
      stops,
      stopped,
      startNote: drip.start ? null : DRIP_NO_START,
      running: drip.running,
    };
  });
}

export interface DripTotalLine {
  id: string;
  /** "Ketamine (drip)" */
  label: string;
  /** "120 mg (typed)", "No total entered" or "Not stopped in this record". */
  total: string;
}

/**
 * One line per drip for the totals, under its own unit and marked "drip" (plan D19). A drip's
 * total is never added to the drug's doses, and two drips are never added to each other.
 */
export function dripTotalLines(steps: readonly CaseInfusionStep[]): DripTotalLine[] {
  const out: DripTotalLine[] = [];
  for (const drip of infusionsOf(steps)) {
    const label = `${drip.drug.trim()} (drip)`;
    if (drip.stops.length === 0) out.push({ id: drip.infusionId, label, total: DRIP_NOT_STOPPED });
    for (const stop of drip.stops) out.push({ id: drip.stops.length > 1 ? `${drip.infusionId}:${stop.id}` : drip.infusionId, label, total: dripTotalText(stop) });
  }
  return out;
}

/** For the controlled-drug log: the totals entered for drips of this drug, each as typed; '' when none. */
export function dripTotalsForDrug(steps: readonly CaseInfusionStep[], drug: Pick<CaseDose, 'drug' | 'drugKey'>): string {
  const id = drugId(drug);
  return infusionsOf(steps)
    .filter((d) => drugId({ drug: d.drug, drugKey: (d.start ?? d.rates[0] ?? d.stops[0])?.drugKey ?? null }) === id)
    .flatMap((d) => d.stops.filter((s) => s.total !== null).map(dripTotalText))
    .join('; ');
}

// --- After the case ---

export interface HandoffLine {
  id: string;
  time: string;
  /** The place as it was shown when this was charted. */
  wentTo: string;
  note: string | null;
  /** The receiver's name as it was then, or a typed name; null when nobody is named. */
  receiver: string | null;
  /** Their role as typed. A label, never a right. */
  receiverRole: string | null;
  /** The lead label they hold on the case's mission (missionRoleLabels.ts), or null. A label: it decides nothing. */
  receiverLead: string | null;
  by: string;
  /** "Went to Recovery area. Taken over by Rana Odeh, recovery nurse." */
  text: string;
}

/** Where the patient went and who took over, in one sentence or two. */
export function handoffText(h: Pick<CaseHandoff, 'wentToLabel' | 'wentToNote' | 'receiverName' | 'receiverRole'>, lead: string | null = null): string {
  const note = h.wentToNote?.trim();
  const name = h.receiverName?.trim();
  const role = h.receiverRole?.trim();
  const where = `Went to ${h.wentToLabel.trim()}${note ? ` (${note})` : ''}.`;
  const who = name ? `Taken over by ${name}${lead ? ` (${lead})` : ''}${role ? `, ${role}` : ''}.` : NOBODY_TOOK_OVER;
  return `${where} ${who}`;
}

export interface AfterLines {
  /** The handoff in force: the newest one that is not struck. Null when every one was struck. */
  current: HandoffLine | null;
  /** Every handoff that counts, oldest first. More than one when the patient was handed on again. */
  all: HandoffLine[];
}

/**
 * The handoffs of a case that count. `leads` are the marker rows of the case's mission, when the
 * reader has them: a receiver who holds a lead's marker there gets the label after their name.
 */
export function afterLines(handoffs: readonly CaseHandoff[], leads?: readonly MarkerOfPerson[] | null): AfterLines {
  const all = byHappened(active(handoffs)).map((h): HandoffLine => {
    const receiverLead = h.receiverName?.trim() ? leadLabelOf(leads, h.receiverUserId) : null;
    return {
      id: h.id,
      time: entryTimeLabel(h.happenedAt, h.enteredAt),
      wentTo: h.wentToLabel.trim(),
      note: h.wentToNote?.trim() || null,
      receiver: h.receiverName?.trim() || null,
      receiverRole: h.receiverRole?.trim() || null,
      receiverLead,
      by: h.authorName,
      text: handoffText(h, receiverLead),
    };
  });
  return { current: all.length > 0 ? all[all.length - 1] : null, all };
}

/** A handoff as a line of the record's entries: "After the case: Went to Ward. Taken over by …". */
export function handoffEntryLine(h: CaseHandoff, leads?: readonly MarkerOfPerson[] | null): string {
  return `After the case: ${handoffText(h, h.receiverName?.trim() ? leadLabelOf(leads, h.receiverUserId) : null)}`;
}

// --- The short case ---

export interface ShortCaseLines {
  /** "Line placement": what the short case was for. */
  kind: string;
  /** Where it was done, as typed; null when nothing was typed. */
  where: string | null;
  /** The charted start and end, "14:05"; null while not charted. */
  started: string | null;
  ended: string | null;
}

export function shortCaseLines(c: Pick<SurgicalCaseRow, 'shortKind' | 'hospital'>, record: CaseRecord): ShortCaseLines {
  const steps = stepTimes(record);
  return {
    kind: shortCaseKindLabel(c.shortKind),
    where: c.hospital?.trim() || null,
    started: steps.anesthesia_start !== undefined ? formatClock(steps.anesthesia_start) : null,
    ended: steps.anesthesia_end !== undefined ? formatClock(steps.anesthesia_end) : null,
  };
}
