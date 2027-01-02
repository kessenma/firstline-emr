// The phone's entry wizard says and decides what the web's does.
//
// utils/demoWizard.ts is a checked copy of apps/web/components/demo/demoEntry.ts (the phone
// cannot import a file of the web app). This file loads BOTH and fails when:
//   - a sentence the two share differs, unless PHONE_WORDS_DIFFER lists it with both wordings;
//   - the web has a sentence the phone neither shows nor lists as left out;
//   - the phone has a sentence the web does not have;
//   - the two give different answers for the same choices (every path through every question,
//     for today's server and for one that also lists the two beta fields);
//   - the phone would send other fields for a choice than the web does.
// It does not compare how many questions are asked: the web asks the third ("Start here"
// first?) from its phase B6 on and the phone not yet; what the phone leaves out is listed in
// LEFT_OUT_UNTIL_START_HERE, and this file holds that list against the web too. Both ask
// "Surgical missions or telehealth?" first when the server offers `demo.setups` (org-modules
// D14), with the same words, and send the answer the same way.
import type { DemoEntryInfo } from '@firstline/shared/demo';
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';
import * as web from '../../../../web/components/demo/demoEntry';
import * as webCalls from '../../../../web/components/demo/demoCalls';
import * as phone from '../demoWizard';

const NAMES = ['Foot & Ankle', 'Spine', 'Hand & Upper Extremity'];

/** What a server offers today: triage, and a clinician with one field and its names. */
const TODAY: DemoEntryInfo = {
  kinds: [
    { role: 'triage', label: 'Triage' },
    { role: 'doctor', label: 'Clinician', field: 'Orthopedics', specialties: NAMES },
  ],
  guides: {},
};

/** The day it also lists the two beta fields. */
const WITH_BETA: DemoEntryInfo = {
  kinds: [
    ...TODAY.kinds,
    { role: 'anesthesia', label: 'Clinician', field: 'Anesthesia', beta: true },
    { role: 'mental', label: 'Clinician', field: 'Mental health', beta: true },
  ],
  guides: {},
};

/**
 * The demo's own entry since the anesthesia clinician joined (apps/web/lib/demo/info.ts): Medicine
 * after "Telehealth", and an Anesthesia field that is not offered after it.
 */
const MEDICINE_NAMES = ['Family medicine', 'Internal medicine', 'Pediatrics'];
const WITH_ANESTHESIA: DemoEntryInfo = {
  kinds: [
    { role: 'triage', label: 'Triage' },
    { role: 'doctor', label: 'Clinician', field: 'Orthopedics', specialties: NAMES, forSetup: { telehealth: { field: 'Medicine', specialties: MEDICINE_NAMES } } },
    { role: 'anesthesia', label: 'Clinician', field: 'Anesthesia', beta: true, notFor: ['telehealth'] },
  ],
  guides: {},
};

const NOTHING = { kinds: [], guides: {} } as DemoEntryInfo;
const NOT_KINDS = { kinds: [null, 7, { role: 'triage' }, { label: 'Triage' }], guides: {} } as unknown as DemoEntryInfo;
const ENTRIES: Array<[string, DemoEntryInfo | null | undefined]> = [
  ['today', TODAY],
  ['with the beta fields', WITH_BETA],
  ['with the anesthesia clinician', WITH_ANESTHESIA],
  ['nothing listed', NOTHING],
  ['things that are not kinds', NOT_KINDS],
  ['no entry', undefined],
  ['null', null],
];

/** The arguments a sentence that is a function is tried with. A new one must be added here. */
const TRIED_WITH: Record<string, unknown[][]> = {
  startBody: [[1], [2], [3], [4]],
  sameAsLastTime: [['Clinician · Orthopedics · Spine · with admin rights']],
  question: [
    [1, 2],
    [2, 2],
    [1, 3],
    [3, 3],
  ],
  lastUsed: [['3 hours ago'], ['just now']],
};

/** Every sentence a value of a text table can say, in a comparable form. */
function said(key: string, value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') {
    const tries = TRIED_WITH[key];
    if (!tries) throw new Error(`"${key}" is a sentence with a blank: add what to try it with to TRIED_WITH`);
    return tries.map((args) => String((value as (...a: unknown[]) => unknown)(...args)));
  }
  if (Array.isArray(value)) return value.flatMap((item, index) => said(`${key}[${index}]`, item));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([name, item]) => said(`${key}.${name}`, item).map((text) => `${name}: ${text}`));
  }
  throw new Error(`"${key}" is not a sentence`);
}

const allSaid = (table: Record<string, unknown>) => Object.entries(table).flatMap(([key, value]) => said(key, value));

const WEB_TEXT = web.WIZARD_TEXT as unknown as Record<string, unknown>;
const PHONE_TEXT = phone.WIZARD_TEXT as unknown as Record<string, unknown>;
const WEB_BOX = web.ACCOUNT_BOX_TEXT as unknown as Record<string, unknown>;
const PHONE_BOX = phone.ACCOUNT_BOX_TEXT as unknown as Record<string, unknown>;
const LEFT_OUT: readonly string[] = phone.LEFT_OUT_UNTIL_START_HERE;
/** What the web itself still leaves out (gone from its file once it asks the third question). */
const WEB_LEFT_OUT: readonly string[] = (web as unknown as { LEFT_OUT_UNTIL_START_HERE?: readonly string[] }).LEFT_OUT_UNTIL_START_HERE ?? [];

describe("the words are the web's", () => {
  it('every sentence both have is the same, or is listed with both wordings', () => {
    const differ = new Map(phone.PHONE_WORDS_DIFFER.map((d) => [d.key as string, d]));
    const compared: string[] = [];
    for (const key of Object.keys(WEB_TEXT)) {
      if (!(key in PHONE_TEXT)) continue;
      compared.push(key);
      const listed = differ.get(key);
      if (listed) {
        expect([key, WEB_TEXT[key], PHONE_TEXT[key]]).toEqual([key, listed.web, listed.phone]);
        expect(listed.why.length).toBeGreaterThan(10);
      } else {
        expect([key, said(key, PHONE_TEXT[key])]).toEqual([key, said(key, WEB_TEXT[key])]);
      }
    }
    // Not a comparison of nothing: the screens' sentences are all there.
    expect(compared.length).toBeGreaterThan(40);
    for (const key of ['startTitle', 'rightsTitle', 'kindTitle', 'infoPoints', 'welcomeTitle', 'resume', 'startFresh', 'problem']) {
      expect(compared).toContain(key);
    }
  });

  it('a listed difference is a real one (remove an entry that no longer differs)', () => {
    for (const listed of phone.PHONE_WORDS_DIFFER) {
      expect(listed.web).not.toBe(listed.phone);
      expect(WEB_TEXT[listed.key]).toBe(listed.web);
      expect(PHONE_TEXT[listed.key]).toBe(listed.phone);
    }
    expect(phone.PHONE_WORDS_DIFFER.map((d) => d.key)).toEqual(['welcomeBody']);
    expect(phone.WIZARD_TEXT.welcomeBody).toBe('This phone already has a demo account:');
  });

  it('the phone has no sentence the web has not', () => {
    expect(Object.keys(PHONE_TEXT).filter((key) => !(key in WEB_TEXT))).toEqual([]);
    expect(Object.keys(PHONE_BOX).filter((key) => !(key in WEB_BOX))).toEqual([]);
  });

  it('what the web says and the phone does not is on the list of what is left out', () => {
    const missing = [
      ...Object.keys(WEB_TEXT).filter((key) => !(key in PHONE_TEXT)).flatMap((key) => said(key, WEB_TEXT[key])),
      ...Object.keys(WEB_BOX).filter((key) => !(key in PHONE_BOX)).flatMap((key) => said(key, WEB_BOX[key])),
    ];
    expect(missing.filter((sentence) => !LEFT_OUT.includes(sentence))).toEqual([]);
  });

  it('what is left out is the third question, in words the web has, and none of it is on the phone', () => {
    const webHas = [...WEB_LEFT_OUT, ...allSaid(WEB_TEXT), ...allSaid(WEB_BOX)];
    expect(LEFT_OUT.filter((sentence) => !webHas.includes(sentence))).toEqual([]);
    const phoneSays = [...allSaid(PHONE_TEXT), ...allSaid(PHONE_BOX)];
    expect(LEFT_OUT.filter((sentence) => phoneSays.includes(sentence))).toEqual([]);
    expect(LEFT_OUT[0]).toBe('Do you want a short "Start here" first?');
  });

  it('the phone counts the questions it asks: two (three with the setup question), the web one more', () => {
    expect(phone.WIZARD_QUESTIONS).toBe(2);
    expect(phone.WIZARD_TEXT.startBody(phone.WIZARD_QUESTIONS)).toContain('Two short questions decide what you see.');
    expect([0, 1]).toContain(web.WIZARD_QUESTIONS - phone.WIZARD_QUESTIONS);
    // The one the web may ask beyond the phone's is the one the phone lists as left out.
    if (web.WIZARD_QUESTIONS > phone.WIZARD_QUESTIONS) expect(allSaid(WEB_TEXT)).toContain(LEFT_OUT[0]);
  });

  it('the box in Profile says the same', () => {
    for (const key of Object.keys(PHONE_BOX)) expect([key, PHONE_BOX[key]]).toEqual([key, WEB_BOX[key]]);
    expect(Object.keys(PHONE_BOX)).toEqual(['title', 'rights', 'rightsNote', 'changeNote']);
  });

  it("the five problem sentences are the same five, and a failed entry shows the server's or the last", () => {
    expect([...phone.SERVER_PROBLEM_SENTENCES]).toEqual([...web.SERVER_PROBLEM_SENTENCES]);
    expect(phone.SERVER_PROBLEM_SENTENCES).toHaveLength(5);
    for (const error of [...web.SERVER_PROBLEM_SENTENCES, 'That demo account is gone. Choose again.', '', '   ', null, undefined, 7, 'CredentialsSignin', 'x'.repeat(201)]) {
      expect([error, phone.entryProblem(error)]).toEqual([error, web.entryProblem(error)]);
    }
  });

  it('the two sentences of a switch that did not work are the web\'s', async () => {
    const noAnswer = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await webCalls.setOwnAdminRights(true, noAnswer)).toEqual({ ok: false, error: phone.ACCOUNT_BOX_PROBLEMS.noConnection });
    const refused = (async () => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch;
    expect(await webCalls.setOwnAdminRights(true, refused)).toEqual({ ok: false, error: phone.ACCOUNT_BOX_PROBLEMS.refused });
  });
});

// ─── The same answers for the same choices ──────────────────────────────────────────────────

type Four = Pick<phone.WizardAnswers, 'adminRights' | 'label' | 'role' | 'specialty'>;
const four = (answers: Four | null): Four | null =>
  answers ? { adminRights: answers.adminRights, label: answers.label, role: answers.role, specialty: answers.specialty } : null;
/** The web's functions take the phone's answers: the fields the phone has are the ones they read. */
const forWeb = (answers: Four) => answers as unknown as web.WizardAnswers;

/** The web's form fields as the JSON the phone sends ("true" and "false" as true and false). */
const asJson = (fields: ReturnType<typeof web.choiceFields>) =>
  fields
    ? {
        role: fields.role,
        adminRights: fields.adminRights === 'true',
        ...('specialty' in fields ? { specialty: fields.specialty } : {}),
        ...('setup' in fields ? { setup: fields.setup } : {}),
      }
    : null;

/** Every set of answers a visitor can reach, and some they cannot. */
function everyPath(entry: DemoEntryInfo): Four[] {
  const out: Four[] = [];
  const labels = [...new Set([...phone.offeredKinds(entry).map((k) => k.label), 'Pilot'])];
  const roles = [...new Set([...phone.offeredKinds(entry).map((k) => k.role as string), 'pilot'])];
  const names = [...NAMES, 'Hand', 'Pediatrics'];
  for (const rights of [null, true, false]) {
    let start: Four = phone.NO_ANSWERS;
    if (rights !== null) start = phone.pickRights(start, rights);
    out.push(start);
    for (const label of labels) {
      const withLabel = phone.pickGroup(entry, start, label);
      out.push(withLabel);
      for (const role of roles) {
        const withRole = phone.pickKind(entry, withLabel, role);
        out.push(withRole);
        for (const name of names) out.push(phone.pickSpecialty(entry, withRole, name));
      }
      for (const name of names) out.push(phone.pickSpecialty(entry, withLabel, name));
    }
  }
  // Answers nobody can reach by picking: the decisions still have to agree.
  out.push({ adminRights: true, label: 'Clinician', role: 'triage', specialty: null });
  out.push({ adminRights: false, label: 'Triage', role: 'triage', specialty: 'Spine' });
  out.push({ adminRights: true, label: 'Clinician', role: 'doctor', specialty: 'Pediatrics' });
  return out;
}

describe('the same answers for the same choices', () => {
  it('what a server offers is read the same', () => {
    for (const [name, entry] of ENTRIES) {
      expect([name, phone.offeredKinds(entry)]).toEqual([name, web.offeredKinds(entry)]);
      expect([name, phone.hasEntryChoices(entry)]).toEqual([name, web.hasEntryChoices(entry)]);
      expect([name, phone.entryGroups(entry)]).toEqual([name, web.entryGroups(entry)]);
      for (const group of phone.entryGroups(entry)) {
        expect([name, group.label, phone.groupNote(group)]).toEqual([name, group.label, web.groupNote(group)]);
        for (const kind of group.kinds) {
          expect(phone.kindName(kind)).toBe(web.kindName(kind));
          expect(phone.kindSpecialties(kind)).toEqual(web.kindSpecialties(kind));
        }
      }
      for (const label of ['Triage', 'Clinician', 'Pilot', null]) {
        expect([name, label, phone.fieldChoices(entry as DemoEntryInfo, label)]).toEqual([name, label, web.fieldChoices(entry as DemoEntryInfo, label)]);
      }
    }
    expect(phone.hasEntryChoices(TODAY)).toBe(true);
    expect(phone.hasEntryChoices(NOTHING)).toBe(false);
  });

  it('nothing is answered at the start, in both', () => {
    expect(four(phone.NO_ANSWERS)).toEqual(four(web.NO_ANSWERS));
    expect(four(phone.NO_ANSWERS)).toEqual({ adminRights: null, label: null, role: null, specialty: null });
  });

  it('every pick gives the same answers, and every decision about them is the same', () => {
    let compared = 0;
    for (const [name, entry] of [ENTRIES[0], ENTRIES[1]] as Array<[string, DemoEntryInfo]>) {
      for (const answers of everyPath(entry)) {
        const at = `${name}: ${JSON.stringify(answers)}`;
        const w = forWeb(answers);
        // The next picks.
        for (const rights of [true, false]) expect([at, four(phone.pickRights(answers, rights))]).toEqual([at, four(web.pickRights(w, rights))]);
        for (const label of ['Triage', 'Clinician', 'Pilot']) {
          expect([at, label, four(phone.pickGroup(entry, answers, label))]).toEqual([at, label, four(web.pickGroup(entry, w, label))]);
        }
        for (const role of ['triage', 'doctor', 'anesthesia', 'mental', 'pilot']) {
          expect([at, role, four(phone.pickKind(entry, answers, role))]).toEqual([at, role, four(web.pickKind(entry, w, role))]);
        }
        for (const specialty of [...NAMES, 'Pediatrics']) {
          expect([at, specialty, four(phone.pickSpecialty(entry, answers, specialty))]).toEqual([at, specialty, four(web.pickSpecialty(entry, w, specialty))]);
        }
        // What they mean.
        expect([at, phone.chosenKind(entry, answers)]).toEqual([at, web.chosenKind(entry, w)]);
        expect([at, phone.rightsAnswered(answers)]).toEqual([at, web.rightsAnswered(w)]);
        expect([at, phone.kindAnswered(entry, answers)]).toEqual([at, web.kindAnswered(entry, w)]);
        expect([at, phone.canEnter(entry, answers)]).toEqual([at, web.canEnter(entry, w)]);
        expect([at, phone.answersWords(entry, answers)]).toEqual([at, web.answersWords(entry, w)]);
        // The one chooser for field and specialty.
        const choices = phone.fieldChoices(entry, answers.label);
        expect([at, phone.fieldChoiceIndex(choices, answers)]).toEqual([at, web.fieldChoiceIndex(web.fieldChoices(entry, answers.label), w)]);
        for (const choice of [...(choices ?? []), undefined]) {
          expect([at, four(phone.pickFieldChoice(answers, choice))]).toEqual([at, four(web.pickFieldChoice(w, choice))]);
        }
        // What is sent.
        expect([at, phone.choiceBody(entry, answers)]).toEqual([at, asJson(web.choiceFields(entry, w))]);
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThan(300);
  });

  it('"Surgical missions or telehealth?" is asked by the same rule, decided and sent the same way', () => {
    const servers = [
      { setups: ['surgical', 'telehealth'] },
      { setups: ['telehealth'] },
      { setups: [] },
      { setups: ['pilot'] },
      { setups: 'telehealth' },
      {},
      null,
      undefined,
    ] as unknown as Array<Parameters<typeof web.setupAsked>[0]>;
    for (const demo of servers) {
      expect([demo, phone.setupAsked(demo)]).toEqual([demo, web.setupAsked(demo)]);
      // The phone asks one question fewer than the web (no "Start here" yet), with or without it.
      expect([demo, phone.wizardQuestions(demo)]).toEqual([demo, web.wizardQuestions(demo) - (web.WIZARD_QUESTIONS - phone.WIZARD_QUESTIONS)]);
    }
    expect(phone.setupAsked(servers[0])).toBe(true);
    expect(phone.wizardQuestions(servers[0])).toBe(phone.WIZARD_QUESTIONS + 1);
    expect(phone.WIZARD_TEXT.startBody(phone.wizardQuestions(servers[0]))).toContain('Three short questions');

    for (const [name, entry] of [ENTRIES[0], ENTRIES[1]] as Array<[string, DemoEntryInfo]>) {
      for (const answers of everyPath(entry)) {
        for (const setup of ['surgical', 'telehealth'] as const) {
          const withSetup = phone.pickSetup(answers, setup);
          const onWeb = web.pickSetup(forWeb(answers), setup);
          const at = `${name}: ${setup} ${JSON.stringify(answers)}`;
          expect([at, withSetup.setup]).toEqual([at, onWeb.setup]);
          for (const asked of [true, false]) {
            expect([at, asked, phone.setupAnswered(asked, withSetup)]).toEqual([at, asked, web.setupAnswered(asked, onWeb)]);
            expect([at, asked, phone.setupAnswered(asked, answers)]).toEqual([at, asked, web.setupAnswered(asked, forWeb(answers))]);
          }
          // What is sent: the answer travels with a full choice, never alone.
          expect([at, phone.choiceBody(entry, withSetup)]).toEqual([at, asJson(web.choiceFields(entry, onWeb))]);
          // And "same as last time" keeps it the same way.
          const keep = () => {
            const kept = new Map<string, string>();
            return { kept, getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
          };
          const p = keep();
          const w = keep();
          phone.rememberChoice(p, entry, withSetup);
          web.rememberChoice(w, entry, onWeb);
          expect([at, [...p.kept]]).toEqual([at, [...w.kept]]);
          expect([at, phone.rememberedAnswers(p, entry)?.setup]).toEqual([at, web.rememberedAnswers(w, entry)?.setup]);
        }
      }
    }
    const full = phone.pickSetup({ adminRights: true, label: 'Triage', role: 'triage', specialty: null }, 'telehealth');
    expect(phone.choiceBody(TODAY, full)).toEqual({ role: 'triage', adminRights: true, setup: 'telehealth' });
    expect(phone.isWizardScreen('setup')).toBe(web.isWizardScreen('setup'));
  });

  it('picking up where one left off sends the same one field', () => {
    expect(phone.RESUME_BODY).toEqual({ resume: web.RESUME_FIELDS.resume === 'true' });
    expect(Object.keys(phone.RESUME_BODY)).toEqual(Object.keys(web.RESUME_FIELDS));
  });

  it('an account reads the same, and so does when it was last used', () => {
    const accounts = [
      { label: 'Clinician', field: 'Orthopedics', specialty: 'Spine', adminRights: true },
      { label: 'Clinician', field: 'Anesthesia', specialty: null, adminRights: false },
      { label: 'Triage', field: null, specialty: null, adminRights: true },
      { label: 'Triage' },
      { label: 'Clinician', field: '', specialty: '', adminRights: null },
    ];
    for (const account of accounts) expect(phone.accountWords(account)).toBe(web.accountWords(account));
    const now = new Date('2026-12-22T12:00:00Z');
    for (const then of ['2026-12-22T12:00:00Z', '2026-12-22T11:59:10Z', '2026-12-22T11:58:00Z', '2026-12-22T11:00:00Z', '2026-12-22T09:00:00Z', '2026-12-21T12:00:00Z', '2026-12-19T00:00:00Z', '2026-12-23T00:00:00Z', 'yesterday', '', null, 7]) {
      expect([then, phone.agoWords(then, now)]).toEqual([then, web.agoWords(then, now)]);
    }
  });

  it("the server's answer about a visitor is read the same", () => {
    const bodies = [
      { known: true, label: 'Clinician', field: 'Orthopedics', specialty: 'Spine', adminRights: true, lastUsed: '2026-12-22T09:00:00Z' },
      { known: true, label: 'Triage', field: null, specialty: null, adminRights: false, lastUsed: '2026-12-22T09:00:00Z', id: 'u1', email: 'x@y.z' },
      { known: true, label: 'Triage' },
      { known: true, label: '' },
      { known: true },
      { known: 'true', label: 'Triage' },
      { known: false },
      {},
      null,
      'known',
      [],
    ];
    for (const body of bodies) expect([body, phone.readVisitorAnswer(body)]).toEqual([body, web.readVisitorAnswer(body)]);
    // Nothing of an account travels with it.
    expect(Object.keys(phone.readVisitorAnswer(bodies[1]) ?? {})).toEqual(['known', 'label', 'field', 'specialty', 'adminRights', 'lastUsed']);
  });

  it('"same as last time" keeps the same three plain choices and offers them again by the same rule', () => {
    expect(phone.REMEMBERED_CHOICE_KEY).toBe(web.REMEMBERED_CHOICE_KEY);
    const keeper = () => {
      const kept = new Map<string, string>();
      return { kept, getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
    };
    for (const [name, entry] of [ENTRIES[0], ENTRIES[1]] as Array<[string, DemoEntryInfo]>) {
      for (const answers of everyPath(entry)) {
        const onPhone = keeper();
        const onWeb = keeper();
        phone.rememberChoice(onPhone, entry, answers);
        web.rememberChoice(onWeb, entry, forWeb(answers));
        const at = `${name}: ${JSON.stringify(answers)}`;
        expect([at, [...onPhone.kept]]).toEqual([at, [...onWeb.kept]]);
        // Read back against what each server offers.
        for (const [, offered] of ENTRIES) {
          expect([at, four(phone.rememberedAnswers(onPhone, offered))]).toEqual([at, four(web.rememberedAnswers(onWeb, offered))]);
        }
      }
    }
    // Text that is not three plain choices is not offered, by either.
    for (const text of ['', 'x', '[]', 'null', '{"role":"doctor"}', '{"adminRights":"yes","role":"triage"}', '{"adminRights":true,"role":"triage","specialty":"Spine"}', '{"adminRights":true,"role":"pilot"}', '{"adminRights":true,"role":"doctor","specialty":"Pediatrics"}', '{"adminRights":false,"role":"doctor"}', `{"adminRights":true,"role":"triage","x":"${'y'.repeat(300)}"}`]) {
      const store = { getItem: () => text, setItem: () => {} };
      expect([text, four(phone.rememberedAnswers(store, TODAY))]).toEqual([text, four(web.rememberedAnswers(store, TODAY))]);
    }
    // A name the server no longer lists, or none for a kind that needs one: not offered.
    const kept = (text: string) => ({ getItem: () => text, setItem: () => {} });
    expect(phone.rememberedAnswers(kept('{"adminRights":true,"role":"doctor","specialty":"Pediatrics"}'), TODAY)).toBeNull();
    expect(phone.rememberedAnswers(kept('{"adminRights":false,"role":"doctor"}'), TODAY)).toBeNull();
    expect(four(phone.rememberedAnswers(kept('{"adminRights":false,"role":"doctor","specialty":"Spine"}'), TODAY))).toEqual({
      adminRights: false,
      label: 'Clinician',
      role: 'doctor',
      specialty: 'Spine',
    });
    const broken = {
      getItem: () => {
        throw new Error('no store');
      },
      setItem: () => {
        throw new Error('no store');
      },
    };
    expect(phone.rememberedAnswers(broken, TODAY)).toBeNull();
    expect(() => phone.rememberChoice(broken, TODAY, { adminRights: true, label: 'Triage', role: 'triage', specialty: null })).not.toThrow();
  });

  it('the screens start the same, and the box in Profile is shown and worded by the same rule', () => {
    for (const known of [true, false]) expect(phone.firstScreen(known)).toBe(web.firstScreen(known));
    for (const screen of ['checking', 'welcome', 'start', 'rights', 'kind', 'fast', 'profile', '', null, 3]) {
      if (typeof screen === 'string' && phone.isWizardScreen(screen)) expect(web.isWizardScreen(screen)).toBe(true);
      else expect(phone.isWizardScreen(screen)).toBe(false);
    }
    const visitor = 'doctor-0123456789abcdef@visitor.demo.firstline.local';
    for (const email of [visitor, 'sara@demo.firstline.local', 'someone@example.org', '', null, undefined]) {
      for (const onDemo of [true, false]) expect(phone.showsAccountBox(onDemo, email)).toBe(web.showsAccountBox(onDemo, email));
    }
    const accounts = [
      { accountType: CLINICIAN, specialties: ['Spine'], email: visitor },
      { accountType: CLINICIAN, specialties: [], email: 'anesthesia-0123456789abcdef@visitor.demo.firstline.local' },
      { accountType: CLINICIAN, specialties: ['Pediatrics'], email: visitor },
      { accountType: TRIAGE, specialties: null, email: 'triage-0123456789abcdef@visitor.demo.firstline.local' },
      { accountType: TRIAGE, specialties: ['Spine'], email: 'admin-0123456789abcdef@visitor.demo.firstline.local' },
      { accountType: null, specialties: null, email: null },
    ];
    for (const [name, entry] of ENTRIES) {
      for (const account of accounts) {
        expect([name, account.email, phone.ownAccountWords(entry, account)]).toEqual([name, account.email, web.ownAccountWords(entry, account)]);
      }
    }
    expect(phone.ownAccountWords(TODAY, accounts[0])).toBe('Clinician · Orthopedics');
  });

  it('after "Telehealth" both offer, decide and send the kind\'s telehealth names (Medicine) the same way', () => {
    const MEDICINE = ['Family medicine', 'Internal medicine', 'Pediatrics'];
    const WITH_TELEHEALTH: DemoEntryInfo = {
      kinds: [
        { role: 'triage', label: 'Triage' },
        {
          role: 'doctor',
          label: 'Clinician',
          field: 'Orthopedics',
          specialties: NAMES,
          forSetup: { telehealth: { field: 'Medicine', specialties: MEDICINE } },
        },
      ],
      guides: {},
    };
    let compared = 0;
    for (const setup of ['telehealth', 'surgical', null] as const) {
      expect([setup, phone.offeredKinds(WITH_TELEHEALTH, setup)]).toEqual([setup, web.offeredKinds(WITH_TELEHEALTH, setup)]);
      expect([setup, phone.entryGroups(WITH_TELEHEALTH, setup)]).toEqual([setup, web.entryGroups(WITH_TELEHEALTH, setup)]);
      for (const label of ['Triage', 'Clinician', null]) {
        expect([setup, label, phone.fieldChoices(WITH_TELEHEALTH, label, setup)]).toEqual([setup, label, web.fieldChoices(WITH_TELEHEALTH, label, setup)]);
      }
      for (const base of everyPath(WITH_TELEHEALTH)) {
        const answers = setup ? phone.pickSetup(base, setup) : base;
        const w = forWeb(answers);
        const at = `${setup}: ${JSON.stringify(answers)}`;
        for (const specialty of [...NAMES, ...MEDICINE]) {
          expect([at, specialty, four(phone.pickSpecialty(WITH_TELEHEALTH, answers, specialty))]).toEqual([at, specialty, four(web.pickSpecialty(WITH_TELEHEALTH, w, specialty))]);
          const picked = phone.pickSpecialty(WITH_TELEHEALTH, phone.pickKind(WITH_TELEHEALTH, phone.pickGroup(WITH_TELEHEALTH, answers, 'Clinician'), 'doctor'), specialty);
          const pickedW = forWeb(picked);
          expect([at, specialty, phone.canEnter(WITH_TELEHEALTH, picked)]).toEqual([at, specialty, web.canEnter(WITH_TELEHEALTH, pickedW)]);
          expect([at, specialty, phone.choiceBody(WITH_TELEHEALTH, picked)]).toEqual([at, specialty, asJson(web.choiceFields(WITH_TELEHEALTH, pickedW))]);
          expect([at, specialty, phone.answersWords(WITH_TELEHEALTH, picked)]).toEqual([at, specialty, web.answersWords(WITH_TELEHEALTH, pickedW)]);
        }
        expect([at, phone.chosenKind(WITH_TELEHEALTH, answers)]).toEqual([at, web.chosenKind(WITH_TELEHEALTH, w)]);
        expect([at, phone.kindAnswered(WITH_TELEHEALTH, answers)]).toEqual([at, web.kindAnswered(WITH_TELEHEALTH, w)]);
        expect([at, phone.choiceBody(WITH_TELEHEALTH, answers)]).toEqual([at, asJson(web.choiceFields(WITH_TELEHEALTH, w))]);
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThan(100);
    // What a telehealth clinician picks from, and sends.
    const tele = phone.pickSetup({ adminRights: false, label: 'Clinician', role: 'doctor', specialty: null }, 'telehealth');
    expect(phone.fieldChoices(WITH_TELEHEALTH, 'Clinician', 'telehealth')?.map((c) => `${c.under} · ${c.text}`)).toEqual(MEDICINE.map((n) => `Medicine · ${n}`));
    expect(phone.choiceBody(WITH_TELEHEALTH, phone.pickSpecialty(WITH_TELEHEALTH, tele, 'Family medicine'))).toEqual({
      role: 'doctor',
      adminRights: false,
      specialty: 'Family medicine',
      setup: 'telehealth',
    });
    expect(phone.pickSpecialty(WITH_TELEHEALTH, tele, 'Spine').specialty).toBeNull();
    // A surgical answer, or none, is as before: the orthopedic names.
    expect(phone.fieldChoices(WITH_TELEHEALTH, 'Clinician', 'surgical')).toEqual(phone.fieldChoices(TODAY, 'Clinician'));
    // "Same as last time" keeps a Medicine name with its answer, and offers it again.
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    const chosen = phone.pickSpecialty(WITH_TELEHEALTH, tele, 'Internal medicine');
    phone.rememberChoice(store, WITH_TELEHEALTH, chosen);
    expect(four(phone.rememberedAnswers(store, WITH_TELEHEALTH))).toEqual(four(web.rememberedAnswers(store, WITH_TELEHEALTH)));
    expect(phone.rememberedAnswers(store, WITH_TELEHEALTH)?.specialty).toBe('Internal medicine');
    // Profile's box reads a Medicine clinician's field the same way.
    const visitor = 'doctor-0123456789abcdef@visitor.demo.firstline.local';
    for (const specialties of [['Family medicine'], ['Spine'], []]) {
      const account = { accountType: CLINICIAN, specialties, email: visitor };
      expect(phone.ownAccountWords(WITH_TELEHEALTH, account)).toBe(web.ownAccountWords(WITH_TELEHEALTH, account));
    }
    expect(phone.ownAccountWords(WITH_TELEHEALTH, { accountType: CLINICIAN, specialties: ['Family medicine'], email: visitor })).toBe('Clinician · Medicine');
  });

  it('the anesthesia clinician: offered after "Surgical missions" and not after "Telehealth", the same way', () => {
    let compared = 0;
    for (const setup of ['telehealth', 'surgical', null] as const) {
      expect([setup, phone.offeredKinds(WITH_ANESTHESIA, setup)]).toEqual([setup, web.offeredKinds(WITH_ANESTHESIA, setup)]);
      expect([setup, phone.entryGroups(WITH_ANESTHESIA, setup)]).toEqual([setup, web.entryGroups(WITH_ANESTHESIA, setup)]);
      expect([setup, phone.fieldChoices(WITH_ANESTHESIA, 'Clinician', setup)]).toEqual([setup, web.fieldChoices(WITH_ANESTHESIA, 'Clinician', setup)]);
      for (const base of everyPath(WITH_ANESTHESIA)) {
        // Answered after the rest (the fast path): a kind the answer does not offer is let go.
        const answers = setup ? phone.pickSetup(base, setup, WITH_ANESTHESIA) : base;
        const w = setup ? web.pickSetup(forWeb(base), setup, WITH_ANESTHESIA) : forWeb(base);
        const at = `${setup}: ${JSON.stringify(base)}`;
        expect([at, four(answers)]).toEqual([at, four(w)]);
        for (const role of ['doctor', 'anesthesia']) {
          expect([at, role, four(phone.pickKind(WITH_ANESTHESIA, answers, role))]).toEqual([at, role, four(web.pickKind(WITH_ANESTHESIA, w, role))]);
        }
        expect([at, phone.chosenKind(WITH_ANESTHESIA, answers)]).toEqual([at, web.chosenKind(WITH_ANESTHESIA, w)]);
        expect([at, phone.canEnter(WITH_ANESTHESIA, answers)]).toEqual([at, web.canEnter(WITH_ANESTHESIA, w)]);
        expect([at, phone.choiceBody(WITH_ANESTHESIA, answers)]).toEqual([at, asJson(web.choiceFields(WITH_ANESTHESIA, w))]);
        expect([at, phone.answersWords(WITH_ANESTHESIA, answers)]).toEqual([at, web.answersWords(WITH_ANESTHESIA, w)]);
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThan(30);
    // After "Surgical missions" the field is asked: Orthopedics (a name follows) or Anesthesia.
    const clinician = phone.pickGroup(WITH_ANESTHESIA, phone.pickSetup({ adminRights: true, label: null, role: null, specialty: null }, 'surgical', WITH_ANESTHESIA), 'Clinician');
    expect(clinician.role).toBeNull();
    const anesthesia = phone.pickKind(WITH_ANESTHESIA, clinician, 'anesthesia');
    expect(phone.choiceBody(WITH_ANESTHESIA, anesthesia)).toEqual({ role: 'anesthesia', adminRights: true, setup: 'surgical' });
    expect(phone.answersWords(WITH_ANESTHESIA, anesthesia)).toBe('Clinician · Anesthesia · with admin rights');
    // After "Telehealth": one field, Medicine; switching there lets Anesthesia go on both.
    expect(phone.fieldChoices(WITH_ANESTHESIA, 'Clinician', 'telehealth')?.some((c) => c.role === 'anesthesia')).toBe(false);
    const switched = phone.pickSetup(anesthesia, 'telehealth', WITH_ANESTHESIA);
    expect(switched).toMatchObject({ label: 'Clinician', role: 'doctor', specialty: null, setup: 'telehealth' });
    expect(four(switched)).toEqual(four(web.pickSetup(forWeb(anesthesia), 'telehealth', WITH_ANESTHESIA)));
    // "Same as last time" never offers it again with a telehealth answer.
    const kept = new Map<string, string>([[phone.REMEMBERED_CHOICE_KEY, JSON.stringify({ adminRights: true, role: 'anesthesia', specialty: null, setup: 'telehealth' })]]);
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(phone.rememberedAnswers(store, WITH_ANESTHESIA)).toBeNull();
    expect(web.rememberedAnswers(store, WITH_ANESTHESIA)).toBeNull();
    // "Welcome back" for the copy: the field's one specialty has its own name and is said once.
    const known = { label: 'Clinician', field: 'Anesthesia', specialty: 'Anesthesia', adminRights: false };
    expect(phone.accountWords(known)).toBe(web.accountWords(known));
    expect(phone.accountWords(known)).toBe('Clinician · Anesthesia · without admin rights');
  });
});
