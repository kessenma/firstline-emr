// The words for a mission's markers (missionRoleLabels.ts): every marker has them, the labels
// say nothing about training or kinds of account, and a label after a name comes from the
// person's own markers on that mission only.
import { describe, expect, test } from 'bun:test';
import { ROLE_LABELS } from '../care-team/constants';
import { MISSION_ROLES } from './api';
import { LEAD_ROLES, MISSION_ROLE_LABELS, leadLabelOf, leadLabelsOf, membersOnlyRefusal, missionRoleInSentence } from './missionRoleLabels';

const everyWord = () => MISSION_ROLES.flatMap((role) => Object.values(MISSION_ROLE_LABELS[role]));

describe('the words for a mission\'s markers', () => {
  test('every marker has a label, a plural and a one-line description', () => {
    expect(Object.keys(MISSION_ROLE_LABELS).sort()).toEqual([...MISSION_ROLES].sort());
    for (const role of MISSION_ROLES) {
      const words = MISSION_ROLE_LABELS[role];
      expect(words.label.trim()).toBe(words.label);
      expect(words.label.length).toBeGreaterThan(3);
      expect(words.plural.length).toBeGreaterThan(words.label.length - 1);
      expect(words.description.includes('\n')).toBe(false);
      expect(words.description.length).toBeGreaterThan(10);
    }
  });

  // The labels' exact words are not repeated here: they are spelled in missionRoleLabels.ts only,
  // and apps/web/lib/missionRoleLabels.guard.test.ts fails when another file spells them.
  test('a planner is still a Planner', () => {
    expect(MISSION_ROLE_LABELS.planner.label).toBe('Planner');
    expect(MISSION_ROLE_LABELS.planner.plural).toBe('Planners');
  });

  test('no label or plural of a marker carries the noun "lead": that word is for a patient\'s care team', () => {
    for (const role of MISSION_ROLES) {
      const { label, plural } = MISSION_ROLE_LABELS[role];
      for (const words of [label, plural]) expect(`${words} :: ${/\bleads?\b/i.test(words)}`).toBe(`${words} :: false`);
    }
  });

  test('a label inside a sentence: lower case, one person or several, and the article before it is "a"', () => {
    for (const role of MISSION_ROLES) {
      const { label, plural } = MISSION_ROLE_LABELS[role];
      expect(missionRoleInSentence(role)).toBe(label.toLowerCase());
      expect(missionRoleInSentence(role, false)).toBe(label.toLowerCase());
      expect(missionRoleInSentence(role, true)).toBe(plural.toLowerCase());
      // "a head of ...", never "an": no label starts with a vowel.
      expect(/^[aeiou]/.test(missionRoleInSentence(role))).toBe(false);
      expect(/^[aeiou]/.test(missionRoleInSentence(role, true))).toBe(false);
    }
    expect(missionRoleInSentence('planner')).toBe('planner');
    expect(membersOnlyRefusal('surgical_lead')).toBe(`Only a member of this mission can be marked ${missionRoleInSentence('surgical_lead')}.`);
  });

  test('two markers never share a label', () => {
    const labels = MISSION_ROLES.map((role) => MISSION_ROLE_LABELS[role].label.toLowerCase());
    expect(new Set(labels).size).toBe(labels.length);
  });

  test('a lead is one of the markers, and a planner is not a lead', () => {
    for (const lead of LEAD_ROLES) expect(MISSION_ROLES).toContain(lead);
    expect(LEAD_ROLES as readonly string[]).not.toContain('planner');
  });

  test('no word claims training, and none calls a marker a kind of account', () => {
    const banned = [/licen[sc]ed/i, /verified/i, /certified/i, /qualified to/i, /user[ -]type/i, /account[ -]type/i];
    for (const text of everyWord()) for (const word of banned) expect(`${text} :: ${word.test(text)}`).toBe(`${text} :: false`);
  });

  test('a lead\'s label is not a word the care team already uses for one patient\'s lead', () => {
    const careTeam = Object.values(ROLE_LABELS).map((w) => w.toLowerCase());
    for (const lead of LEAD_ROLES) {
      const label = MISSION_ROLE_LABELS[lead].label.toLowerCase();
      expect(careTeam).not.toContain(label);
      expect(label).not.toBe('lead surgeon');
    }
  });

  test('the labels after a name: the person\'s own lead markers, in the leads\' order', () => {
    const roles = [
      ...[...LEAD_ROLES].reverse().map((role) => ({ userId: 'a', role })),
      { userId: 'a', role: 'planner' },
      { userId: 'b', role: 'planner' },
      { userId: 'c', role: LEAD_ROLES[0] },
      { userId: 'd', role: 'a_marker_from_a_newer_server' },
    ];
    expect(leadLabelsOf(roles, 'a')).toEqual(LEAD_ROLES.map((role) => MISSION_ROLE_LABELS[role].label));
    expect(leadLabelOf(roles, 'a')).toBe(LEAD_ROLES.map((role) => MISSION_ROLE_LABELS[role].label).join(' · '));
    expect(leadLabelsOf(roles, 'c')).toEqual([MISSION_ROLE_LABELS[LEAD_ROLES[0]].label]);
    // A planner, an unknown marker, nobody, and markers not loaded yet: no label.
    for (const who of ['b', 'd', 'nobody', null, undefined]) {
      expect(leadLabelsOf(roles, who)).toEqual([]);
      expect(leadLabelOf(roles, who)).toBeNull();
    }
    expect(leadLabelsOf(undefined, 'a')).toEqual([]);
    expect(leadLabelsOf(null, 'a')).toEqual([]);
  });

  test('the refusal for someone who is not on the mission names the marker by its label', () => {
    for (const role of MISSION_ROLES) {
      expect(membersOnlyRefusal(role)).toContain(MISSION_ROLE_LABELS[role].label.toLowerCase());
      expect(membersOnlyRefusal(role)).toContain('member of this mission');
    }
  });
});
