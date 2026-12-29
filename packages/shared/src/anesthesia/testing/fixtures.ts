// packages/shared/src/anesthesia/testing/fixtures.ts
// Builders for anesthesia prototype tests. Times are given as "HH:MM" (or "HH:MM:SS") on one
// made-up day in this machine's own time zone, so "14:05" reads as 14:05 wherever the tests run.
// Dose numbers in the tests are arbitrary (7, 11, 13…): they stand for "what someone typed".
import { emptyMonitors } from '../catalog';
import type { CaseHandoff } from '../handoffs';
import type { CaseInfusionStep } from '../infusions';
import type {
  AnesCase,
  CaseChecklist,
  CaseDose,
  CaseEvent,
  CaseFluid,
  CaseReading,
  CaseRecord,
  EntryBase,
  EventKind,
  FluidKind,
  Monitors,
  MonitorKey,
  PauseKey,
} from '../types';

/** Milliseconds for a clock time on the fixture day (3 March 2026, local time). */
export function at(clock: string): number {
  const [h, m, s] = clock.split(':').map(Number);
  return new Date(2026, 2, 3, h, m, s ?? 0, 0).getTime();
}

export function iso(clock: string): string {
  return new Date(at(clock)).toISOString();
}

let counter = 0;
const nextId = (prefix: string) => `${prefix}-${++counter}`;

function base(prefix: string, clock: string, over: Partial<EntryBase> = {}): EntryBase {
  return {
    id: nextId(prefix),
    caseId: 'case-1',
    happenedAt: iso(clock),
    enteredAt: iso(clock),
    authorId: 'user-1',
    authorName: 'Dr Test',
    deviceId: 'device-1',
    status: 'final',
    struckAt: null,
    struckByName: null,
    ...over,
  };
}

export function event(kind: EventKind, clock: string, over: Partial<CaseEvent> = {}): CaseEvent {
  return { ...base('ev', clock), kind, detail: null, ...over };
}

export function dose(
  drug: string,
  amount: number,
  unit: string,
  clock: string,
  over: Partial<CaseDose> = {},
): CaseDose {
  return {
    ...base('dose', clock),
    drug,
    drugKey: null,
    strength: null,
    dose: amount,
    unit,
    withEpinephrine: false,
    volumeMl: null,
    mgPerMl: null,
    route: 'IV',
    calledOutBy: null,
    readBack: false,
    ...over,
  };
}

export function fluid(kind: FluidKind, volumeMl: number, clock: string, over: Partial<CaseFluid> = {}): CaseFluid {
  return { ...base('fluid', clock), kind, label: null, volumeMl, ...over };
}

export function reading(clock: string, over: Partial<CaseReading> = {}): CaseReading {
  return {
    ...base('round', clock),
    pulse: 76,
    systolic: 118,
    diastolic: 72,
    spo2: 98,
    etco2: null,
    respiration: null,
    temperature: null,
    respondsToVoice: null,
    ...over,
  };
}

export function checklist(pause: PauseKey, clock: string, over: Partial<CaseChecklist> = {}): CaseChecklist {
  return { ...base('check', clock), pause, answers: {}, ...over };
}

/**
 * One entry of a drip. A start names itself: give it an `id` and use that as the `infusionId` of
 * its rate changes and its stop. The numbers stand for "what someone typed".
 */
export function infusionStep(
  step: CaseInfusionStep['step'],
  drug: string,
  clock: string,
  over: Partial<CaseInfusionStep> = {},
): CaseInfusionStep {
  const entry = base('inf', clock);
  return {
    ...entry,
    infusionId: step === 'start' ? (over.id ?? entry.id) : '',
    step,
    drug,
    drugKey: null,
    strength: null,
    route: null,
    rate: null,
    rateUnit: null,
    total: null,
    totalUnit: null,
    totalSource: null,
    ...over,
  };
}

/** Where the patient went after the case, and who took over. */
export function handoff(wentToLabel: string, clock: string, over: Partial<CaseHandoff> = {}): CaseHandoff {
  return {
    ...base('ho', clock),
    wentTo: wentToLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    wentToLabel,
    wentToNote: null,
    receiverUserId: null,
    receiverName: null,
    receiverRole: null,
    ...over,
  };
}

export function record(over: Partial<CaseRecord> = {}): CaseRecord {
  return { events: [], doses: [], fluids: [], readings: [], checklists: [], ...over };
}

/** Monitors with the named ones in use; the rest not in use, with a reason. */
export function monitors(...inUse: MonitorKey[]): Monitors {
  const out = emptyMonitors();
  for (const key of Object.keys(out) as MonitorKey[]) {
    out[key] = inUse.includes(key) ? { inUse: true, reason: '' } : { inUse: false, reason: 'Not available here' };
  }
  return out;
}

export function anesCase(over: Partial<AnesCase> = {}): AnesCase {
  return {
    id: 'case-1',
    patientId: 'patient-1',
    operation: 'Tibial nail',
    staffingMode: 'provider',
    technique: 'Spinal',
    templateKey: 'spinal',
    monitors: monitors('pulse_oximeter', 'bp_cuff'),
    skippedSteps: [],
    noSeparateWatcher: false,
    status: 'running',
    createdAt: iso('13:55'),
    createdByName: 'Dr Test',
    deviceId: 'device-1',
    signedAt: null,
    signedByName: null,
    ...over,
  };
}
