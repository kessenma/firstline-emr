// packages/shared/src/anesthesia/listHistory.test.ts
// The History's lines and the words of the admin's switch (round 2, phase 6C).
import { describe, expect, test } from 'bun:test';
import { MISSION_ROLE_LABELS } from '../my-cases/missionRoleLabels';
import { ANESTHESIA_BETA_NOTE } from '../beta-features';
import { LISTS_SWITCH_OFF_MESSAGE } from './leadRights';
import type { AnesthesiaListChangeRow } from './listChanges';
import {
  LEADS_SWITCH_LINES,
  LEADS_SWITCH_OFF_UNTIL,
  LEADS_SWITCH_TITLE,
  LISTS_ARE_SHARED,
  LISTS_LOCKED_KEPT,
  LISTS_SWITCHED_OFF,
  LIST_HISTORY_DEMO_NOTE,
  LIST_HISTORY_NOTE,
  LIST_SAVE_FAILED,
  STALE_SAVE_KEPT,
  afterListSave,
  byAsWords,
  changesOfList,
  listChangeWords,
  listsEditorsWhy,
  readListSaveRefusal,
  staleSaveWords,
} from './listHistory';

const LEAD = MISSION_ROLE_LABELS.anesthesia_lead;

function line(over: Partial<AnesthesiaListChangeRow>): AnesthesiaListChangeRow {
  return {
    id: 'made-up-id',
    list: 'drug_list',
    rowKey: 'made-up-drug',
    change: 'changed',
    before: null,
    after: null,
    byId: null,
    byName: 'Made-up Person',
    byAs: 'admin',
    missionId: null,
    at: '2026-12-29T08:00:00.000Z',
    ...over,
  };
}

describe("the admin's switch", () => {
  test('its title is the phase\'s sentence, with the label from the labels file', () => {
    expect(LEADS_SWITCH_TITLE).toBe(`${LEAD.plural} can change the drug list and the case templates`);
    expect(LEADS_SWITCH_OFF_UNTIL.startsWith('Off until an admin switches it on.')).toBe(true);
  });

  test('the sentences name the mark by its label in lower case, with "a" before it', () => {
    const word = LEAD.label.toLowerCase();
    const by = Object.fromEntries(LEADS_SWITCH_LINES.map((l) => [l.key, l.text]));
    expect(by.who.startsWith(`A ${word} is a person an admin has marked for one mission, in that mission's Cases settings.`)).toBe(true);
    expect(by.can.startsWith(`While this is on, a person who is ${word} for a mission that is not completed, and is on that mission, can add,`)).toBe(true);
    expect(by.kept).toBe(
      `Every change to the two lists is kept with who made it and when, an admin's as well as a ${word}'s: see History under each list. Admins get a notice when a ${word} changes a list.`,
    );
    expect(LIST_HISTORY_NOTE).toBe(`Every saved change, newest first: an admin's and a ${word}'s alike. A line is never changed or removed.`);
    expect(listsEditorsWhy('anesthesia_lead', 'Made-up org')).toBe(
      `An admin of Made-up org has let ${LEAD.plural.toLowerCase()} change them. Every change is kept with your name and the time, and admins get a notice.`,
    );
    // No sentence is left with the bare noun the care team uses for one patient.
    const all = [...LEADS_SWITCH_LINES.map((l) => l.text), LIST_HISTORY_NOTE, listsEditorsWhy('anesthesia_lead', 'Made-up org')].join(' ');
    expect(/\bleads?\b/i.test(all)).toBe(false);
    expect(/\ban head\b/i.test(all)).toBe(false);
  });

  test('it says what a lead can change, what stays with admins, and that every change is kept', () => {
    const by = Object.fromEntries(LEADS_SWITCH_LINES.map((l) => [l.key, l.text]));
    expect(by.can).toContain('drug list');
    expect(by.can).toContain('case templates');
    expect(by.can).toContain('not completed');
    for (const kept of ['limit table', 'clearances', 'Beta switch']) expect(by.stays).toContain(kept);
    expect(by.kept).toContain('who made it and when');
    expect(by.kept).toContain('History');
    expect(by.holds).toContain('no dose');
    expect(by.holds).toContain('charts nothing');
  });

  test('a lead is a mark on a person: no sentence calls it a kind of account or a role, and none vouches for anyone', () => {
    const all = [LEADS_SWITCH_TITLE, LEADS_SWITCH_OFF_UNTIL, ...LEADS_SWITCH_LINES.map((l) => l.text), LISTS_ARE_SHARED, listsEditorsWhy('admin', 'Made-up org'), listsEditorsWhy('anesthesia_lead', 'Made-up org'), LIST_HISTORY_NOTE].join(' ');
    for (const word of [/user type/i, /account type/i, /\brole\b/i, /licen[sc]ed/i, /verified/i, /certified/i, /qualified to/i]) expect(word.test(all)).toBe(false);
    expect(LEADS_SWITCH_LINES.find((l) => l.key === 'who')!.text).toContain('not a kind of account');
  });

  test('no sentence proposes a dose, a rate or a total', () => {
    const all = [...LEADS_SWITCH_LINES.map((l) => l.text), LISTS_ARE_SHARED, STALE_SAVE_KEPT, LISTS_LOCKED_KEPT].join(' ');
    for (const word of [/\brate\b/i, /\btotal\b/i, /mg\/kg/i, /\bmaximum\b/i]) expect(word.test(all)).toBe(false);
    // The In review words are the shared constant's, not retyped here.
    expect(ANESTHESIA_BETA_NOTE).toBe('Built from research. Not yet reviewed by an anesthesiologist.');
  });
});

describe('a refused save', () => {
  test('the switch going off: exactly the sentence the server sends', () => {
    expect(LISTS_SWITCHED_OFF).toBe('An admin has switched this off. Your change was not saved.');
    expect(LISTS_SWITCHED_OFF).toBe(LISTS_SWITCH_OFF_MESSAGE);
    expect(LISTS_LOCKED_KEPT).toContain('copy');
  });

  test('a row someone changed meanwhile: who and when', () => {
    expect(staleSaveWords('Made-up Person', '29 Dec 2026, 09:05')).toBe('Made-up Person changed this on 29 Dec 2026, 09:05, after you opened it. Your change was not saved.');
    expect(staleSaveWords(null, null)).toBe('Someone changed this after you opened it. Your change was not saved.');
    expect(STALE_SAVE_KEPT).toContain('What you typed is still here');
  });
});

describe("reading the server's answer to a refused save", () => {
  test('a row changed meanwhile: who and when, as the server sent them', () => {
    expect(readListSaveRefusal(409, { error: 'Made-up Person changed this since you opened it. Your change was not saved.', code: 'changed_meanwhile', changedByName: 'Made-up Person', changedAt: '2026-12-29T08:00:00.000Z' })).toEqual({
      kind: 'stale',
      who: 'Made-up Person',
      at: '2026-12-29T08:00:00.000Z',
    });
    expect(readListSaveRefusal(409, { code: 'changed_meanwhile', changedByName: null })).toEqual({ kind: 'stale', who: null, at: null });
  });

  test("the switch went off, or the right ended: the server's own sentence, and the editors lock", () => {
    expect(readListSaveRefusal(403, { error: LISTS_SWITCH_OFF_MESSAGE, code: 'lists_switch_off' })).toEqual({ kind: 'locked', message: 'An admin has switched this off. Your change was not saved.' });
    expect(readListSaveRefusal(403, { error: 'Made-up refusal.', code: 'not_allowed' })).toEqual({ kind: 'locked', message: 'Made-up refusal.' });
    expect(readListSaveRefusal(404, null).kind).toBe('locked');
    expect(readListSaveRefusal(401, {}).kind).toBe('locked');
  });

  test('a fault in what was sent keeps the editors open; no answer concludes nothing', () => {
    expect(readListSaveRefusal(400, { error: 'Invalid request', details: ['Made-up fault one.', 'Made-up fault two.'] })).toEqual({ kind: 'invalid', messages: ['Made-up fault one.', 'Made-up fault two.'] });
    expect(readListSaveRefusal(400, { error: 'Made-up fault.' })).toEqual({ kind: 'invalid', messages: ['Made-up fault.'] });
    expect(readListSaveRefusal(0, null)).toEqual({ kind: 'failed', message: LIST_SAVE_FAILED });
    expect(readListSaveRefusal(500, { error: 'Made-up' })).toEqual({ kind: 'failed', message: LIST_SAVE_FAILED });
    // A conflict that is not about a changed row is not read as one.
    expect(readListSaveRefusal(409, { code: 'something_else' }).kind).toBe('failed');
  });

  test('only a saved row closes the form: every refusal keeps it open, with the refusal beside it', () => {
    expect(afterListSave({ ok: true })).toEqual({ closeForm: true, refusal: null });
    for (const refusal of [
      readListSaveRefusal(409, { code: 'changed_meanwhile', changedByName: 'Made-up Person', changedAt: '2026-12-29T08:00:00.000Z' }),
      readListSaveRefusal(403, { error: LISTS_SWITCH_OFF_MESSAGE, code: 'lists_switch_off' }),
      readListSaveRefusal(400, { details: ['Made-up fault.'] }),
      readListSaveRefusal(0, null),
    ]) {
      expect(afterListSave({ ok: false, refusal })).toEqual({ closeForm: false, refusal });
    }
  });

  test('the demo note says the lines are samples and the built-in lists stay in use', () => {
    expect(LIST_HISTORY_DEMO_NOTE).toContain('sample lines');
    expect(LIST_HISTORY_DEMO_NOTE).toContain('built-in');
  });
});

describe('a line of the History', () => {
  test('in which capacity: the lead label comes from the labels file', () => {
    expect(byAsWords('admin')).toBe('as admin');
    expect(byAsWords('anesthesia_lead')).toBe(`as ${LEAD.label}`);
  });

  test('added, switched off, switched on', () => {
    expect(listChangeWords(line({ change: 'added', after: { key: 'made-up-drug', name: 'Made-up drug', active: true } }))).toEqual({ what: 'Added Made-up drug', details: [] });
    expect(listChangeWords(line({ change: 'switched_off', before: { name: 'Made-up drug', active: true }, after: { name: 'Made-up drug', active: false } }))).toEqual({
      what: 'Switched off Made-up drug',
      details: [],
    });
    expect(listChangeWords(line({ change: 'switched_on', before: { name: 'Made-up drug', active: false }, after: { name: 'Made-up drug', active: true } })).what).toBe('Switched on Made-up drug');
  });

  test('a change says each field that differs, as it was and as it is', () => {
    const said = listChangeWords(
      line({
        before: { name: 'Made-up drug', strengths: ['made-up strength A'], unit: 'mg', route: 'IV', drugClass: null, controlled: true, antibiotic: false, position: 2, active: true },
        after: { name: 'Made-up drug, renamed', strengths: ['made-up strength A', 'made-up strength B'], unit: 'mg', route: 'IV', drugClass: null, controlled: false, antibiotic: false, position: 0, active: true },
      }),
    );
    expect(said.what).toBe('Changed Made-up drug, renamed');
    expect(said.details).toEqual([
      'Name: Made-up drug → Made-up drug, renamed',
      'Strengths stocked: made-up strength A → made-up strength A, made-up strength B',
      'Controlled drug: yes → no',
      'Place in the list: 3 → 1',
    ]);
  });

  test('a template: steps and reminders by their words, buttons by their keys, an empty list as "none"', () => {
    const said = listChangeWords(
      line({
        list: 'case_templates',
        rowKey: 'made-up-template',
        before: { name: 'Made-up template', technique: null, steps: ['anesthesia_start', 'incision'], drugButtons: [], reminders: [], position: 0, active: true },
        after: { name: 'Made-up template', technique: 'Made-up technique', steps: ['incision', 'anesthesia_start'], drugButtons: ['made-up-drug'], reminders: [], position: 0, active: true },
      }),
    );
    expect(said.what).toBe('Changed Made-up template');
    expect(said.details).toHaveLength(3);
    expect(said.details[0]).toBe('Technique: none → Made-up technique');
    expect(said.details[1].startsWith('Steps: ')).toBe(true);
    expect(said.details[1]).not.toContain('anesthesia_start');
    expect(said.details[2]).toBe('Drug buttons: none → made-up-drug');
  });

  test('a line with no name falls back on the row key; a field the list does not have is not shown', () => {
    expect(listChangeWords(line({ rowKey: 'made-up-key', before: { somethingElse: 1 }, after: { somethingElse: 2 } }))).toEqual({ what: 'Changed made-up-key', details: [] });
  });

  test('the lines of one list out of both', () => {
    const both = [line({ id: 'a' }), line({ id: 'b', list: 'case_templates' }), line({ id: 'c' })];
    expect(changesOfList(both, 'drug_list').map((c) => c.id)).toEqual(['a', 'c']);
    expect(changesOfList(both, 'case_templates').map((c) => c.id)).toEqual(['b']);
  });
});
