// packages/shared/src/anesthesia/settingsPage.test.ts
// The words and the form of a mission's Anesthesia settings page: what the sentences may and
// may not say, what a draft sends, and the order of the team.
import { describe, expect, test } from 'bun:test';
import { ANESTHESIA_BETA_NOTE } from '../beta-features';
import { LEAD_ROLES, MISSION_ROLE_LABELS } from '../my-cases/missionRoleLabels';
import { DRUG_LIST, TEMPLATES } from './catalog';
import { missionAnesthesiaDefaults, builtInDestinations, validateMissionAnesthesiaSettings, type MissionAnesthesiaSettings } from './missionSettings';
import * as page from './settingsPage';

const defaults = missionAnesthesiaDefaults();
const sentences = (): string[] =>
  Object.values(page)
    .flatMap((value) => {
      if (typeof value === 'string') return [value];
      if (value === page.SETTING_WORDS) return Object.values(page.SETTING_WORDS).flatMap((w) => [w.label, w.help, w.defaultWords]);
      return [];
    })
    .concat(page.leadLabelsOnPage([...LEAD_ROLES]))
    .concat([page.askAnAdmin('Made-up clinic'), page.levelLine('Not stated'), page.lastChangedLine('Made-up person', '1 Jan 2027, 10:00') ?? '']);

describe('the words of the page', () => {
  test('the In review words are the exact ones', () => {
    expect(ANESTHESIA_BETA_NOTE).toBe('Built from research. Not yet reviewed by an anesthesiologist.');
  });

  test('the drip setting says the figure shows beside the field and nothing is filled in', () => {
    const help = page.SETTING_WORDS.dripFigure.help;
    expect(help).toContain('a person types the total');
    expect(help).toContain('beside that field');
    expect(help).toContain('one tap takes it');
    expect(help).toContain('Nothing is filled in for them.');
    expect(page.SETTING_WORDS.dripFigure.defaultWords).toBe('off');
  });

  test("the minutes between rounds: the phone's After tab counts with them, and never an alarm", () => {
    const help = page.SETTING_WORDS.recoveryRoundMinutes.help;
    // The phone's After tab reads the stored minutes: its case screen hands the mission's figure
    // (useCaseMissionSettings) to the tab, which counts when the next round is due with it
    // (apps/mobile, utils/__tests__/anesthesiaSettingsWords.test.ts holds that). The web's record
    // does not read them, so the sentence names the phone app only. Still no reminder is promised.
    expect(help).toBe(
      'How often rounds are charted in recovery on this mission. The After tab in the phone app counts with it. It is not an alarm: nothing sounds and nothing is coloured.',
    );
    expect(help).not.toMatch(/does not use it yet|kept for/);
    expect(help).not.toMatch(/shows when|reminder/i);
    expect(help).toContain('It is not an alarm: nothing sounds and nothing is coloured.');
    expect(page.SETTING_WORDS.recoveryRoundMinutes.defaultWords).toBe('15 minutes');
  });

  test('a setting no screen reads yet says so', () => {
    // The phone's drip form reads the drip switch now (anesthesia round 2, phase 7), so its
    // sentence lost its last part, which said no screen charted a drip.
    expect(page.SETTING_WORDS.dripFigure.help).not.toContain('No screen charts a drip yet');
    expect(page.SETTING_WORDS.dripFigure.help.endsWith('Nothing is filled in for them.')).toBe(true);
    // The Theatre list reads the other one now (apps/web/lib/anesthesia/listFacts.ts): its help
    // says what the setting does and no longer that nothing reads it.
    expect(page.SETTING_WORDS.listLastRound.help).toBe(
      'On a case that is running or in recovery, the Theatre list shows the last charted round and how long ago it was charted, as plain text.',
    );
    expect(page.SETTING_WORDS.listLastRound.help).not.toMatch(/yet|nothing today/);
  });

  test('no sentence proposes a dose, a rate or a limit, or names a unit of one', () => {
    for (const line of sentences()) {
      expect({ line, bad: /\b(mg|mcg|ml\/h|mg\/kg|recommended|suggested dose|maximum dose|should give)\b/i.test(line) }).toEqual({ line, bad: false });
    }
  });

  test('a level is a label: no sentence says anyone was checked, and a lead is never a type of account', () => {
    for (const line of sentences()) {
      expect({ line, bad: /licen[sc]ed|verified|certified|qualified to|user type|account type/i.test(line) }).toEqual({ line, bad: false });
    }
    expect(page.LEVEL_IS_A_LABEL).toContain('It is a label');
    expect(page.levelLine('Nurse anesthetist, in training')).toBe('Level: Nurse anesthetist, in training');
  });

  test("the page's address names the mission, or the organization's own list", () => {
    expect(page.anesthesiaSettingsPath('a7c43f81-496d-5c26-ae53-97faf1ac3d5d')).toBe('/anesthesia-settings/a7c43f81-496d-5c26-ae53-97faf1ac3d5d');
    expect(page.anesthesiaSettingsPath(null)).toBe('/anesthesia-settings/org');
  });

  test('who changed the settings last is said only when a time is known', () => {
    expect(page.lastChangedLine('Made-up person', '1 Jan 2027, 10:00')).toBe('Last changed by Made-up person, 1 Jan 2027, 10:00.');
    expect(page.lastChangedLine(null, '1 Jan 2027, 10:00')).toBe('Last changed 1 Jan 2027, 10:00.');
    expect(page.lastChangedLine('Made-up person', null)).toBeNull();
  });
});

describe('the form', () => {
  const stored = (over: Partial<MissionAnesthesiaSettings> = {}): MissionAnesthesiaSettings => ({ ...defaults, ...over });

  test('with no list of its own a mission shows every built-in place, switched on', () => {
    const draft = page.settingsDraftOf(defaults);
    expect(draft.destinations.map((d) => d.key)).toEqual(builtInDestinations().map((d) => d.key));
    expect(draft.destinations.every((d) => d.on && d.builtIn)).toBe(true);
    expect(draft).toMatchObject({ dripFigure: false, listLastRound: true, recoveryRoundMinutes: '15' });
    expect(page.isDefaultSetting('destinations', defaults)).toBe(true);
  });

  test('a mission with its own list shows the built-in places it left out as switched off, and its own after them', () => {
    const builtIn = builtInDestinations();
    const own = stored({ destinations: [builtIn[0], { key: 'guest_house', label: 'Guest house' }] });
    const draft = page.destinationDrafts(own);
    expect(draft.filter((d) => d.on).map((d) => d.key)).toEqual([builtIn[0].key, 'guest_house']);
    expect(draft.filter((d) => d.builtIn && !d.on)).toHaveLength(builtIn.length - 1);
    expect(draft[draft.length - 1]).toEqual({ key: 'guest_house', label: 'Guest house', on: true, builtIn: false });
    expect(page.isDefaultSetting('destinations', own)).toBe(false);
  });

  test('an untouched form sends nothing', () => {
    expect(page.readSettingsDraft(page.settingsDraftOf(defaults), defaults)).toEqual({ ok: true, input: {}, changed: false });
  });

  test('only what changed is sent, and the server takes it', () => {
    const draft = { ...page.settingsDraftOf(defaults), dripFigure: true, recoveryRoundMinutes: ' 20 ' };
    const read = page.readSettingsDraft(draft, defaults);
    expect(read).toEqual({ ok: true, input: { dripFigure: true, recoveryRoundMinutes: 20 }, changed: true });
    if (read.ok) expect(validateMissionAnesthesiaSettings(read.input).ok).toBe(true);
  });

  test('minutes outside the range, a fraction or a word are said, not sent', () => {
    for (const typed of ['', '4', '121', '12.5', 'ten', '-15', '1e2']) {
      const read = page.readSettingsDraft({ ...page.settingsDraftOf(defaults), recoveryRoundMinutes: typed }, defaults);
      expect({ typed, ok: read.ok }).toEqual({ typed, ok: false });
      if (!read.ok) expect(read.errors).toEqual(['Minutes between rounds is a whole number from 5 to 120.']);
    }
  });

  test('switching a place off sends the shorter list; switching every place off is refused', () => {
    const draft = page.settingsDraftOf(defaults);
    const shorter = { ...draft, destinations: draft.destinations.map((d, i) => (i === 0 ? { ...d, on: false } : d)) };
    const read = page.readSettingsDraft(shorter, defaults);
    expect(read.ok && read.input.destinations?.map((d) => d.key)).toEqual(builtInDestinations().slice(1).map((d) => d.key));
    const none = page.readSettingsDraft({ ...draft, destinations: draft.destinations.map((d) => ({ ...d, on: false })) }, defaults);
    expect(none).toEqual({ ok: false, errors: [page.DESTINATIONS_NEED_ONE] });
  });

  test('the built-in list is saved as the mission\'s own only when the person says so', () => {
    const draft = page.settingsDraftOf(defaults);
    expect(page.readSettingsDraft(draft, defaults, false)).toMatchObject({ ok: true, changed: false });
    const confirmed = page.readSettingsDraft(draft, defaults, true);
    expect(confirmed.ok && confirmed.changed).toBe(true);
    expect(confirmed.ok && confirmed.input.destinations).toEqual(builtInDestinations());
  });

  test('a place is added with a key of its own; an empty, a repeated or a too long name is said', () => {
    const list = page.settingsDraftOf(defaults).destinations;
    const added = page.addDestination(list, '  Guest   house ');
    expect(added.ok && added.list[added.list.length - 1]).toMatchObject({ label: 'Guest house', on: true, builtIn: false });
    expect(added.ok && new Set(added.list.map((d) => d.key)).size).toBe(list.length + 1);
    expect(page.addDestination(list, '   ')).toEqual({ ok: false, error: 'Type the name of the place.' });
    expect(page.addDestination(list, list[0].label.toUpperCase()).ok).toBe(false);
    expect(page.addDestination(list, 'x'.repeat(81)).ok).toBe(false);
    if (added.ok) {
      const read = page.readSettingsDraft({ ...page.settingsDraftOf(defaults), destinations: added.list }, defaults);
      expect(read.ok && validateMissionAnesthesiaSettings(read.input).ok).toBe(true);
    }
  });
});

describe('the team', () => {
  const member = (name: string, over: Partial<page.MissionTeamMember> = {}): page.MissionTeamMember => ({
    id: name,
    name,
    image: null,
    specialties: [],
    level: 'Not stated',
    markers: [],
    ...over,
  });

  test('the anesthesia lead first, then another lead, then people holding Anesthesia, then the rest; by name inside each', () => {
    const team = [
      member('Zed surgeon', { specialties: ['Spine'] }),
      member('Sam surgeon', { markers: ['surgical_lead'], specialties: ['Spine'] }),
      member('Yara nurse', { specialties: ['Anesthesia'] }),
      member('Bo lead', { markers: ['anesthesia_lead'], specialties: ['Foot & Ankle'] }),
      member('Ana nurse', { specialties: ['Anesthesia'] }),
      member('Abe planner', { markers: ['planner'] }),
    ];
    expect(page.orderTeam(team).map((m) => m.name)).toEqual(['Bo lead', 'Sam surgeon', 'Ana nurse', 'Yara nurse', 'Abe planner', 'Zed surgeon']);
  });

  test('a lead\'s label is read from the labels file; a planner and an unknown marker show none and move nobody', () => {
    // The words come from the labels file, the anesthesia lead's first whatever the order stored.
    expect(page.leadLabelsOnPage(['anesthesia_lead'])).toEqual([MISSION_ROLE_LABELS.anesthesia_lead.label]);
    expect(page.leadLabelsOnPage(['surgical_lead'])).toEqual([MISSION_ROLE_LABELS.surgical_lead.label]);
    expect(page.leadLabelsOnPage(['surgical_lead', 'planner', 'anesthesia_lead'])).toEqual([
      MISSION_ROLE_LABELS.anesthesia_lead.label,
      MISSION_ROLE_LABELS.surgical_lead.label,
    ]);
    // A planner is not a lead, and a marker this build does not know shows nothing.
    expect(page.leadLabelsOnPage(['planner'])).toEqual([]);
    expect(page.leadLabelsOnPage(['zz_made_up'])).toEqual([]);
    // A surgical lead is listed with the leads, after the anesthesia lead; it is still only a label.
    expect(page.teamRank(member('x', { markers: ['surgical_lead'] }))).toBe(1);
    expect(page.teamRank(member('x', { markers: ['anesthesia_lead', 'surgical_lead'] }))).toBe(0);
    expect(page.teamRank(member('x', { markers: ['zz_made_up'] }))).toBe(3);
    expect(page.teamCountWords(1, 0)).toBe('1 person');
    expect(page.teamCountWords(7, 2)).toBe('7 people, 2 local staff');
  });
});

describe('what an admin holds', () => {
  test('with nothing of its own an organization uses the built-in drafts, and no limit table', () => {
    const lines = page.adminHeldLines({ drugs: [], templates: [], limitTableId: null, clearanceRule: 'triage' });
    expect(lines.map((l) => l.key)).toEqual(['beta', 'drug_list', 'templates', 'limit_table', 'clearance']);
    const value = Object.fromEntries(lines.map((l) => [l.key, l.value]));
    expect(value.drug_list).toBe(`The built-in drafts (${DRUG_LIST.length} drugs)`);
    expect(value.templates).toBe(`The built-in drafts (${TEMPLATES.length} templates)`);
    expect(value.limit_table).toBe('None picked. The local anesthetic check is off.');
    expect(value.clearance).toBe('Triage only');
  });

  test("its own lists are counted, with what is switched off; a limit table is named, never its numbers", () => {
    const lines = page.adminHeldLines({
      drugs: [{ active: true }, { active: true }, { active: false }],
      templates: [{ active: true }],
      limitTableId: 'own',
      clearanceRule: 'both',
    });
    const value = Object.fromEntries(lines.map((l) => [l.key, l.value]));
    expect(value.drug_list).toBe("The organization's own (2 drugs, 1 switched off)");
    expect(value.templates).toBe("The organization's own (1 template)");
    expect(value.limit_table).toBe("The organization's own table");
    for (const line of lines) expect({ line: line.value, number: /\d+(\.\d+)?\s*(mg|ml)/i.test(line.value) }).toEqual({ line: line.value, number: false });
  });
});
