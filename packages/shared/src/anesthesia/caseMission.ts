// packages/shared/src/anesthesia/caseMission.ts
// Which mission a new case goes on, when it is started from a patient's chart.
//
// The owner's answer: "A case started from a chart takes the mission the patient is planned on;
// with none or several, the person picks one." A mission's Anesthesia settings (minutes between
// rounds in recovery, the places a patient can go, the drip figure) reach a case through its
// mission, so a case with no mission follows the organization's own.
//
// Pure: the phone feeds it the rows it holds (it works offline) and asks or says the same thing
// with and without a connection. It gives no right: the server decides what it stores, with
// `missionAcceptedForNewCase` below (apps/web/lib/anesthesia/caseMission.ts). A case's mission
// is set once, at the start.
//
//   planned on   the patient has a case that is planned (not started, not cancelled) on the
//                mission, and the mission is not completed
//   one          the case takes it; the form says which, in one line
//   several      the person picks among them; nothing is picked beforehand
//   none         the person picks among the missions they are on that are not completed, or
//                "No mission"; nothing is picked beforehand. With no such mission nothing is
//                asked and the case has no mission
import type { I18n } from '../i18n';
import { RECORD_ENGLISH, i18nFor } from './reader';

/** A mission a case can go on, as the form names it. */
export interface CaseMissionOption {
  id: string;
  name: string;
}

/** What the function reads. Each list is as the app holds it; nothing here is looked up. */
export interface CaseMissionFacts {
  /** The patient's cases, in any state: only planned, not cancelled ones with a mission count. */
  patientCases: readonly { missionId: string | null; status: string | null; cancelledAt: unknown }[];
  /** The missions the app knows. A mission that is not listed here is never offered. */
  missions: readonly { id: string; name: string; status: string | null }[];
  /** The ids of the missions the person starting the case is on now. */
  memberOf: readonly string[];
}

export type CaseMissionChoice =
  /** The patient is planned on exactly one mission: the case takes it. */
  | { kind: 'one'; mission: CaseMissionOption }
  /**
   * The person picks. `from` says why: the patient is planned on several (`planned`), or on
   * none and these are the person's own missions (`mine`, where "No mission" is offered too).
   */
  | { kind: 'pick'; from: 'planned' | 'mine'; missions: CaseMissionOption[]; noMission: boolean }
  /** Nothing to ask: the case has no mission. */
  | { kind: 'none' };

/** What the person answered: a mission's id, null for "No mission", undefined for no answer yet. */
export type CaseMissionAnswer = string | null | undefined;

const COMPLETED = 'completed';

/** The question of the start form about the mission, from the rows the app holds. */
export function missionChoiceForNewCase(facts: CaseMissionFacts): CaseMissionChoice {
  // Missions that can still take a case, in the order the app lists them, each once.
  const open = facts.missions.filter((m) => !!m.id && m.status !== COMPLETED);
  const pick = (ids: ReadonlySet<string>): CaseMissionOption[] => {
    const out: CaseMissionOption[] = [];
    for (const m of open) {
      if (ids.has(m.id) && !out.some((o) => o.id === m.id)) out.push({ id: m.id, name: m.name });
    }
    return out;
  };

  const plannedOn = new Set<string>();
  for (const c of facts.patientCases) {
    if (c.missionId && c.status === 'planned' && !c.cancelledAt) plannedOn.add(c.missionId);
  }
  const planned = pick(plannedOn);
  if (planned.length === 1) return { kind: 'one', mission: planned[0]! };
  if (planned.length > 1) return { kind: 'pick', from: 'planned', missions: planned, noMission: false };

  const mine = pick(new Set(facts.memberOf));
  if (mine.length === 0) return { kind: 'none' };
  return { kind: 'pick', from: 'mine', missions: mine, noMission: true };
}

/** True when the choice offers this mission: the one it takes, or one the person may pick. */
export function missionOffered(choice: CaseMissionChoice, missionId: string): boolean {
  if (choice.kind === 'one') return choice.mission.id === missionId;
  if (choice.kind === 'pick') return choice.missions.some((m) => m.id === missionId);
  return false;
}

/** What the server reads before it stores the mission a client names for a new case. */
export interface CaseMissionLinks {
  /** The mission of each case the patient has, in any state (cancelled ones too). */
  patientCaseMissions: readonly (string | null)[];
  /** The ids of the missions the caller is on now. */
  memberOf: readonly string[];
}

/**
 * The server's side of the same rule: it stores the mission a client names only when the
 * patient has a case on it, or the caller is on it. Anything else is left out and the case is
 * kept, with no mission.
 *
 * Wider than the form on purpose, and never narrower (the test holds that): a phone starts a
 * case from the rows it held at that moment and may send it hours later. By then the plan it
 * read may have started, been cancelled, or its mission completed; the case still belongs there.
 */
export function missionAcceptedForNewCase(links: CaseMissionLinks, missionId: string): boolean {
  if (!missionId) return false;
  return links.patientCaseMissions.includes(missionId) || links.memberOf.includes(missionId);
}

/**
 * The mission of the case about to start, from the choice and the person's answer. While a
 * question is open and not answered the case cannot start: nothing is picked for the person.
 */
export function missionOfNewCase(
  choice: CaseMissionChoice,
  answer: CaseMissionAnswer,
  i18n: I18n = RECORD_ENGLISH,
): { ok: true; missionId: string | null } | { ok: false; error: string } {
  if (choice.kind === 'one') return { ok: true, missionId: choice.mission.id };
  if (choice.kind === 'none') return { ok: true, missionId: null };
  if (answer === null && choice.noMission) return { ok: true, missionId: null };
  if (typeof answer === 'string' && missionOffered(choice, answer)) return { ok: true, missionId: answer };
  const { t } = i18nFor(i18n);
  return { ok: false, error: t('Say which mission this case is on.') };
}

export interface CaseMissionWords {
  /** One mission: the line the form shows before the person confirms. */
  line: string | null;
  /** A choice: the question and the line under it. */
  question: string | null;
  hint: string | null;
  /** The label of the choice that gives the case no mission. */
  noMission: string;
}

/** The words of the start form about the mission. A mission's name is data: never translated. */
export function caseMissionWords(choice: CaseMissionChoice, i18n: I18n = RECORD_ENGLISH): CaseMissionWords {
  const { t, value } = i18nFor(i18n);
  const noMission = t('No mission');
  if (choice.kind === 'one') {
    return {
      line: t('This case goes on {mission}, the mission this patient is planned on.', { mission: value(choice.mission.name) }),
      question: null,
      hint: null,
      noMission,
    };
  }
  if (choice.kind === 'none') return { line: null, question: null, hint: null, noMission };
  return {
    line: null,
    question: t('Which mission is this case on?'),
    hint:
      choice.from === 'planned'
        ? t('This patient is planned on more than one mission.')
        : t('This patient is not planned on a mission. Pick one of yours, or no mission.'),
    noMission,
  };
}
