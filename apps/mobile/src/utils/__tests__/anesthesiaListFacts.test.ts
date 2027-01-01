// The facts behind the anesthesia line of the phone's Theatre list and My cases
// (utils/anesthesia/listFacts.ts). Held here:
// - only a started case that is not signed and not cancelled carries the line;
// - a record this phone holds is read from its own rows into the shared line's words, in the
//   shared order, a struck round never being the last round;
// - the count of missing things is the count the record's own Missing rule gives;
// - the last round follows the mission's synced setting: off leaves it out, no row is the
//   shared default, another mission's row changes nothing;
// - the lead's label is the shared one, only for a marker held on the case's own mission;
// - a case the phone does not hold has no facts from the phone; the server's answer is used
//   only with a connection, its round is never put back, and the phone's own facts win;
// - what is asked of the server is only the days of the cases still without facts;
// - the time of day follows the person's time display and the mission's zone.
// Made-up people and numbers only.
import { caseTimers, lastReadingLine, listFactsLineText, missingList, missionAnesthesiaDefaults } from '@firstline/shared/anesthesia';
import { leadLabelOf } from '@firstline/shared/my-cases';
import {
  AWAY_CASE,
  HELD_CASE,
  HELD_PATIENT,
  LEAD_NAME,
  LEAD_USER,
  MISSION_ID,
  NOW_MS,
  awayAnswer,
  heldReadingRows,
  heldRows,
  listedCases,
  markerRows,
  otherCases,
  settingsRow,
} from '../../testing/anesthesiaListRows';
import {
  askKey,
  casesWithLine,
  factsFromAnswer,
  heldListFacts,
  lastRoundShownFor,
  listClock,
  listFactsAsk,
  mergeListFacts,
} from '../anesthesia/listFacts';
import { BUILT_IN_LISTS, templateFor } from '../anesthesia/lists';
import { markersFromRows } from '../myCases/leadMarkers';
import { caseFromRow, eventsFromRows, readingsFromRows, toAnesCase } from '../anesthesia/rows';

const markers = markersFromRows(markerRows);
const held = (more: Parameters<typeof heldRows>[0] = {}, listed = listedCases) =>
  heldListFacts({ listed, rows: heldRows(more), markers, nowMs: NOW_MS });
const lineOf = (entry: NonNullable<ReturnType<ReturnType<typeof held>['get']>>) =>
  listFactsLineText({ entry, readAtMs: NOW_MS, clock: () => 'CLOCK' });
const LEAD_LABEL = leadLabelOf([{ userId: LEAD_USER, role: 'anesthesia_lead' }], LEAD_USER);

describe('which cases carry the line', () => {
  it('only a started case that is not signed and not cancelled, each once', () => {
    const all = [...otherCases, ...listedCases, listedCases[0]!];
    expect(casesWithLine(all).map((c) => c.id)).toEqual([HELD_CASE, AWAY_CASE]);
  });
});

describe('a record this phone holds', () => {
  it('reads into the shared words in the shared order', () => {
    const entry = held().get(HELD_CASE)!;
    const missing = entry.facts.missingCount;
    expect(missing).toBeGreaterThan(0);
    expect(LEAD_LABEL).toBeTruthy();
    expect(lineOf(entry)).toBe(
      `42 min since anesthesia start · ${LEAD_NAME} (${LEAD_LABEL}) charting · ${missing} missing · ASA IV · Airway expected to be difficult · CLOCK · 121/77 · pulse 81 · SpO2 97 · 6 min ago`,
    );
  });

  it('counts what the record’s own Missing rule lists for the case', () => {
    const rows = heldRows();
    const anesCase = caseFromRow(rows.cases[0])!;
    const record = { events: eventsFromRows(rows.events), doses: [], fluids: [], readings: readingsFromRows(rows.readings), checklists: [] };
    const listed = missingList({
      anesCase: toAnesCase(anesCase),
      template: templateFor(BUILT_IN_LISTS, anesCase.templateKey),
      record,
      drugs: BUILT_IN_LISTS.drugMarks,
      weightKg: 62,
      nowMs: NOW_MS,
    });
    expect(caseTimers(record, NOW_MS).sinceStartMs).toBe(42 * 60_000);
    expect(held().get(HELD_CASE)!.facts.missingCount).toBe(listed.length);
  });

  it('a struck round is never the last round', () => {
    const round = held().get(HELD_CASE)!.facts.lastRound!;
    expect(round.at).toBe(heldReadingRows[1]!.happened_at);
    expect(round.text).not.toContain('150');
  });

  it('with no round charted the line says so in the shared words and gives no age', () => {
    const entry = held({ readings: [] }).get(HELD_CASE)!;
    expect(entry.facts.lastRound).toBeNull();
    expect(lineOf(entry).endsWith(` · ${lastReadingLine(null)}`)).toBe(true);
    expect(lineOf(entry)).not.toMatch(/ago/);
  });

  it('says "Nobody charting" when the record’s lock is free, and no label then', () => {
    const free = held({ cases: [{ ...heldRows().cases[0]!, charting_user_id: null, charting_user_name: null }] }).get(HELD_CASE)!;
    expect(free.chartingLead).toBeNull();
    expect(lineOf(free)).toContain('Nobody charting');
  });

  it('gives a lead’s label only for a marker held on the case’s own mission', () => {
    expect(held().get(HELD_CASE)!.chartingLead).toBe(LEAD_LABEL);
    const elsewhere = markersFromRows(markerRows.filter((r) => r.mission_id !== MISSION_ID));
    const entry = heldListFacts({ listed: listedCases, rows: heldRows(), markers: elsewhere, nowMs: NOW_MS }).get(HELD_CASE)!;
    expect(entry.chartingLead).toBeNull();
    expect(lineOf(entry)).toContain(`${LEAD_NAME} charting`);
  });

  it('names the airway only when the tick was answered yes, and ASA only from class IV up', () => {
    const answered = (airway: object, asa: number) => held({ assessments: [{ ...heldRows().assessments[0]!, asa_class: asa, airway: JSON.stringify(airway) }] }).get(HELD_CASE)!;
    expect(answered({ expected_difficult: 'no' }, 4).airway).toBeNull();
    expect(answered({ mallampati: '4' }, 4).airway).toBeNull();
    expect(answered({ expected_difficult: 'yes' }, 3).facts.asa).toBeNull();
    expect(held({ assessments: [] }).get(HELD_CASE)!.airway).toBeNull();
  });

  it('has no facts for a case whose rows are not on this phone', () => {
    const facts = held();
    expect([...facts.keys()]).toEqual([HELD_CASE]);
    expect(held({ cases: [] }).size).toBe(0);
  });
});

describe('the last round and the mission’s setting', () => {
  it('no row is the shared default', () => {
    expect(lastRoundShownFor([], MISSION_ID)).toBe(missionAnesthesiaDefaults().listLastRound);
    expect(lastRoundShownFor(undefined, null)).toBe(missionAnesthesiaDefaults().listLastRound);
  });

  it('off leaves the round out of the facts and out of the line', () => {
    const entry = held({ missionSettings: [settingsRow(0)] }).get(HELD_CASE)!;
    expect(entry.lastRoundShown).toBe(false);
    expect(entry.facts.lastRound).toBeNull();
    expect(lineOf(entry)).not.toMatch(/121\/77|pulse|SpO2|ago|CLOCK/);
  });

  it('on shows it; another mission’s row changes nothing', () => {
    expect(held({ missionSettings: [settingsRow(1)] }).get(HELD_CASE)!.lastRoundShown).toBe(true);
    const other = held({ missionSettings: [settingsRow(0, 'mission-2')] }).get(HELD_CASE)!;
    expect(other.lastRoundShown).toBe(missionAnesthesiaDefaults().listLastRound);
  });
});

describe('the cases this phone does not hold', () => {
  const answer = factsFromAnswer(awayAnswer);
  const merge = (connected: boolean, a = answer) =>
    mergeListFacts({ listed: listedCases, held: held(), heldReadAtMs: NOW_MS, answer: a, connected });

  it('asks the server only for the days of the cases still without facts', () => {
    const missing = listedCases.filter((c) => c.id === AWAY_CASE);
    expect(listFactsAsk({ mine: false, missionId: MISSION_ID }, missing)).toEqual({ mine: false, missionId: MISSION_ID, from: '2026-03-03', to: '2026-03-03' });
    expect(listFactsAsk({ mine: true, missionId: MISSION_ID }, missing)).toEqual({ mine: true, missionId: null, from: '2026-03-03', to: '2026-03-03' });
    expect(listFactsAsk({ mine: false, missionId: MISSION_ID }, [])).toBeNull();
    expect(askKey(null)).toBe('');
  });

  it('with a connection the server’s answer is used as it came: the round is not put back', () => {
    const merged = merge(true);
    expect(merged.get(AWAY_CASE)!.source).toBe('server');
    expect(merged.get(AWAY_CASE)!.entry).toBe(awayAnswer.cases[0]);
    const text = listFactsLineText({ entry: merged.get(AWAY_CASE)!.entry, readAtMs: NOW_MS });
    expect(text).toBe('72 min since anesthesia start · Dr Sami Made-up charting · Nothing missing');
  });

  it('without a connection there is no entry for it, and the held case keeps its own', () => {
    const merged = merge(false);
    expect(merged.has(AWAY_CASE)).toBe(false);
    expect(merged.get(HELD_CASE)!.source).toBe('phone');
  });

  it('the phone’s own facts win over an answer that names the same case', () => {
    const both = factsFromAnswer({ ...awayAnswer, cases: [...awayAnswer.cases, { ...awayAnswer.cases[0]!, caseId: HELD_CASE }] });
    expect(merge(true, both).get(HELD_CASE)!.source).toBe('phone');
  });

  it('an answer that is not the route’s shape gives nothing', () => {
    expect(factsFromAnswer(null)).toBeNull();
    expect(factsFromAnswer({ error: 'Mission Not Found' })).toBeNull();
    expect(factsFromAnswer({ readAt: 'not a time', cases: [] })).toBeNull();
    expect(merge(true, null).has(AWAY_CASE)).toBe(false);
  });

  it('a case the patient of which is held but whose rows are missing is not answered by the phone', () => {
    expect(held({ cases: [] }, [{ ...listedCases[0]!, patientId: HELD_PATIENT }]).size).toBe(0);
  });
});

describe('the time of day of the round', () => {
  const moment = '2026-03-09T12:36:00.000Z';
  it('follows the 12 or 24 hour choice in the mission’s zone', () => {
    expect(listClock({ timeFormat: '24h', timeZoneMode: 'mission', homeTimeZone: null }, 'Asia/Amman')(moment)).toBe('15:36');
    expect(listClock({ timeFormat: '12h', timeZoneMode: 'mission', homeTimeZone: null }, 'Asia/Amman')(moment)).toBe('3:36 PM');
  });
  it('follows the home zone when the person chose it', () => {
    expect(listClock({ timeFormat: '24h', timeZoneMode: 'home', homeTimeZone: 'Asia/Tokyo' }, 'Asia/Amman')(moment)).toBe('21:36');
  });
  it('a moment that does not read is written as dashes', () => {
    expect(listClock({ timeFormat: '24h', timeZoneMode: 'mission', homeTimeZone: null }, 'Asia/Amman')('nonsense')).toBe('--:--');
  });
});
