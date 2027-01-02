// scripts/sync-rig/src/scenario.ts
// A scenario is data: who takes part and an ordered list of steps. The generator makes one
// from a seed with no look at the server, so the same seed always gives the same scenario, and
// a scenario saved as JSON (cases/) runs again as it is.
//
// Rows are named by symbols ("$p1", "$n4"). The runner gives each symbol a fresh id per run,
// so a scenario can run many times against the same database.
import { Rng } from './rng';

export type Role = 'admin' | 'triage' | 'doctorA' | 'doctorB' | 'doctorC' | 'pending' | 'leaver';

/** What each kind of account is. doctorA and doctorC share a specialty; doctorB has another. */
export const ROLE_FACTS: Record<Role, { accountType: 'Doctor' | 'Triage'; specialty?: 'S1' | 'S2'; admin?: true; approved: boolean }> = {
  admin: { accountType: 'Triage', admin: true, approved: true },
  triage: { accountType: 'Triage', approved: true },
  doctorA: { accountType: 'Doctor', specialty: 'S1', approved: true },
  doctorB: { accountType: 'Doctor', specialty: 'S2', approved: true },
  doctorC: { accountType: 'Doctor', specialty: 'S1', approved: true },
  pending: { accountType: 'Doctor', specialty: 'S2', approved: false },
  leaver: { accountType: 'Doctor', specialty: 'S1', approved: true },
};

export type ListKind = 'allergy' | 'medication' | 'problem';

/** A local write on a phone (src/phone/writes.ts). Ids are symbols until the runner fills them. */
export type WriteOp =
  | { kind: 'patient.create'; id: string; firstName: string; lastName: string; dob?: string; complaint?: string; city?: string; specialty?: string | null; items?: { id: string; kind: ListKind; text: string }[] }
  | { kind: 'patient.edit'; id: string; fields: Record<string, string> }
  | { kind: 'dashboard.edit'; id: string; fields: Record<string, string> }
  | { kind: 'note.create'; id: string; patientId: string; text: string; draft: boolean }
  | { kind: 'note.edit'; id: string; text: string }
  | { kind: 'note.publish'; id: string }
  | { kind: 'note.delete'; id: string }
  | { kind: 'list.add'; id: string; patientId: string; listKind: ListKind; text: string }
  | { kind: 'list.edit'; id: string; note: string }
  | { kind: 'list.remove'; id: string }
  | { kind: 'vitals.add'; patientId: string; ids: string[]; heartRate: number; systolic?: number; diastolic?: number }
  | { kind: 'vital.remove'; id: string }
  | { kind: 'visit.remove'; id: string }
  | { kind: 'team.join'; id: string; patientId: string; role: string; lead: boolean }
  | { kind: 'team.leave'; patientId: string }
  | { kind: 'team.yield'; patientId: string }
  | { kind: 'linkcode.create'; id: string; patientId: string; code: string }
  /** Only in cases: the row a build before the F2 fix queued offline (writes.ts). */
  | { kind: 'linkcode.queuedByEarlierBuild'; id: string; patientId: string; code: string }
  // The anesthesia record (src/phone/anesthesia.ts). Staff and handover name scenario roles;
  // the runner adds `people` (role → account id and name) before the phone gets the op.
  | { kind: 'anes.start'; id: string; patientId: string; mode: AnesMode; operation: string; staff: { id: string; role: AnesStaffRole; who: Role }[]; people?: People }
  | { kind: 'anes.entry'; id: string; caseId: string; table: AnesEntryTable; minutesAgo?: number; replaces?: string; step?: string }
  | { kind: 'anes.strike'; id: string; caseId: string; table: AnesEntryTable }
  | { kind: 'anes.sign'; caseId: string }
  | { kind: 'anes.take'; caseId: string }
  | { kind: 'anes.handover'; caseId: string; to: Role; staffId: string; people?: People };

export type AnesMode = 'provider' | 'surgeon_led' | 'local_only';
export type AnesStaffRole = 'surgeon' | 'anesthesia_provider' | 'watcher';
/** The phone's names for the six entry tables (utils/anesthesia/rows.ts PhoneEntryTable). */
export type AnesEntryTable = 'events' | 'doses' | 'fluids' | 'readings' | 'checklists' | 'controlledDrugs';
export type People = Partial<Record<Role, { userId: string; name: string }>>;

/** A request through the web API, as a web user or as the phone's own online-only screens. */
export type ApiOp =
  | { kind: 'api.patient.create'; id: string; firstName: string; lastName: string; specialty?: string | null }
  | { kind: 'api.patient.edit'; id: string; fields: Record<string, string> }
  | { kind: 'api.patient.specialties'; id: string; specialties: string[] }
  | { kind: 'api.note.save'; id: string; patientId: string; text: string; draft: boolean }
  /** The web's Publish of a note: only `draft: false` (cases only; the generator does not make it). */
  | { kind: 'api.note.publish'; id: string; patientId: string }
  | { kind: 'api.list.add'; id: string; patientId: string; listKind: ListKind; text: string }
  | { kind: 'api.list.edit'; id: string; patientId: string; note: string }
  | { kind: 'api.team.join'; id: string; patientId: string; role: string; lead: boolean }
  | { kind: 'api.team.leave'; patientId: string }
  | { kind: 'api.look.start'; patientId: string; reason: string }
  | { kind: 'api.medorder.create'; patientId: string; text: string }
  | { kind: 'api.rx.create'; patientId: string; text: string }
  | { kind: 'api.message.send'; to: Role; text: string }
  | { kind: 'api.settings.set'; field: string; value: string | boolean }
  | { kind: 'admin.approve'; who: Role }
  | { kind: 'admin.deny'; who: Role }
  | { kind: 'admin.reapprove'; who: Role }
  | { kind: 'admin.signOutPhones'; who: Role }
  | { kind: 'admin.patient.delete'; id: string }
  /** An admin switches a beta feature (the anesthesia record) on or off for the organization. */
  | { kind: 'admin.beta'; key: string; enabled: boolean }
  /** The assessment before a case, written on the web (the phone has no form for it). */
  | { kind: 'api.anes.assessment'; id: string; patientId: string; caseId?: string; asaClass: number };

export type Step =
  /** A local write on a phone. */
  | { do: 'write'; phone: number; op: WriteOp }
  /** A request through the API, by a web user (`as`) or from a phone's online-only screen. */
  | { do: 'api'; as?: Role; phone?: number; op: ApiOp }
  /** The phone's network: the web API, the sync stream, or both. */
  | { do: 'net'; phone: number; api?: 'up' | 'down'; sync?: 'up' | 'down' }
  /** The next matching upload from this phone goes wrong in the given way. */
  /** `then: 'offline'` (loseAnswer only, cases only): the link drops with that answer, and the phone has no web API until a `net` step brings it back. */
  | { do: 'fault'; phone: number; kind: 'loseAnswer' | 'status'; status?: number; count?: number; path?: string; then?: 'offline' }
  /** The app is killed (no goodbye) and started again from its files. */
  | { do: 'kill'; phone: number }
  | { do: 'restart'; phone: number }
  /** Sign out; with unsent rows the app asks, and `unsent` is what the person answers. */
  | { do: 'signOut'; phone: number; remove: boolean; unsent?: 'send' | 'discard' | 'cancel' }
  /** Sign in on this phone as an account (its own, or another one: an account switch). */
  | { do: 'signIn'; phone: number; as: Role; unsent?: 'send' | 'discard' | 'cancel' }
  /**
   * Rows of other features in the shared offline queue, and the account switcher's own; with
   * `held`, refused anesthesia changes the phone holds (anesthesia_unsent) instead.
   */
  | { do: 'queueForeign'; phone: number; count: number; held?: boolean }
  | { do: 'switchType'; phone: number }
  /** The whole stack: the sync service cut off from the network, the web API unreachable. */
  | { do: 'syncService'; state: 'cut' | 'back' }
  | { do: 'webApi'; state: 'down' | 'up' }
  /** Wait until every phone that can settle has settled. */
  /** One web user sends several requests at the same moment (two tabs, a page that saves in parallel). Cases only; the generator does not make it. */
  | { do: 'together'; as: Role; ops: ApiOp[] }
  | { do: 'settle' }
  | { do: 'wait'; ms: number };

export interface Scenario {
  /** Format version of this file. */
  v: 1;
  name: string;
  seed?: number;
  /** The account each phone starts signed in as (index = phone number). */
  phones: Role[];
  /** Web users that act through the API. */
  web: Role[];
  steps: Step[];
  note?: string;
}

export interface GenerateOptions {
  /** Main steps (setup and the closing steps come on top). */
  steps?: number;
  phones?: number;
  /** Leave whole kinds of step out (used when shrinking and by the regression cases). */
  without?: string[];
  /**
   * The anesthesia record: switch the beta feature on first, and add anesthesia steps (cases,
   * entries, strikes, signatures, who is charting, assessments on the web). Off by default,
   * so every seed without it keeps the scenario it always had.
   */
  anesthesia?: boolean;
}

const FIRST = ['Amal', 'Bashir', 'Cyra', 'Dalia', 'Elias', 'Farah', 'Ghada', 'Hadi', 'Iman', 'Jad', 'Kamal', 'Lina'];
const LAST = ['Testrow', 'Rigford', 'Sampleton', 'Mockwell', 'Trialson', 'Fakenham', 'Probeson', 'Checkley'];
const STATUSES = ['Pre-Op / Not Cleared', 'Pre-Op / Cleared', 'Post-Op / In-Patient', 'Post-Op / Discharged'];
const PRIORITIES = ['Routine', 'Moderate', 'Urgent', 'Emergency'];
const TEAM_ROLES = ['consulting', 'surgeon', 'assistant'];

interface Model {
  patients: { sym: string; byPhone?: number }[];
  notes: { sym: string; patient: string; phone?: number }[];
  items: { sym: string; patient: string }[];
  vitals: { sym: string; patient: string; enc: string }[];
  offline: Set<number>;
  dead: Set<number>;
  signedOut: Set<number>;
  on: Role[];
  n: number;
}

/** The scenario for a seed. Pure: no clock, no server, no randomness but the seed's. */
export function generateScenario(seed: number, options: GenerateOptions = {}): Scenario {
  const rng = new Rng(seed);
  const without = new Set(options.without ?? []);
  const phoneCount = options.phones ?? rng.int(3, 6);
  // An admin and two doctors of different specialties always; the rest by the seed.
  const extra = rng.shuffle<Role>(['triage', 'doctorC', 'pending', 'leaver']);
  const phones: Role[] = (['admin', 'doctorA', 'doctorB'] as Role[]).concat(extra.slice(0, phoneCount - 3));
  const web: Role[] = ['admin', 'triage', 'doctorB'];
  const m: Model = {
    patients: [], notes: [], items: [], vitals: [],
    offline: new Set(), dead: new Set(), signedOut: new Set(), on: [...phones], n: 0,
  };
  const sym = (p: string) => `$${p}${++m.n}`;
  const text = (what: string) => `${what} ${seed}-${m.n + 1}-${rng.int(100, 999)}`;
  const steps: Step[] = [];
  const usable = () => phones.map((_, i) => i).filter((i) => !m.dead.has(i) && !m.signedOut.has(i) && m.on[i] !== 'pending');
  const online = () => usable().filter((i) => !m.offline.has(i));

  // Setup: patients every later step can fight over, made on the web by the admin.
  const specs: (string | null)[] = ['S1', 'S2', 'S1', null];
  for (let i = 0; i < 3; i++) {
    const p = sym('p');
    m.patients.push({ sym: p });
    steps.push({ do: 'api', as: 'admin', op: { kind: 'api.patient.create', id: p, firstName: rng.pick(FIRST), lastName: rng.pick(LAST), specialty: specs[i] } });
  }
  steps.push({ do: 'settle' });
  if (options.anesthesia) {
    // The record is a beta feature: the admin switches it on before anything else.
    steps.push({ do: 'api', as: 'admin', op: { kind: 'admin.beta', key: 'anesthesia_record', enabled: true } }, { do: 'settle' });
  }

  const patient = () => rng.pick(m.patients).sym;
  const writeFor = (phone: number): WriteOp => {
    const kind = rng.weighted<string>([
      ['patient.create', 6], ['patient.edit', 6], ['dashboard.edit', 10], ['note.create', 10], ['note.edit', 6],
      ['note.publish', 2], ['note.delete', 2], ['list.add', 9], ['list.edit', 4], ['list.remove', 3],
      ['vitals.add', 7], ['vital.remove', 2], ['visit.remove', 1], ['team.join', 7], ['team.leave', 3],
      ['team.yield', 1], ['linkcode.create', 2],
    ].filter(([k]) => !without.has(k as string)) as [string, number][]);
    switch (kind) {
      case 'patient.create': {
        const p = sym('p');
        const items = rng.chance(0.5) ? [{ id: sym('i'), kind: rng.pick<ListKind>(['allergy', 'medication', 'problem']), text: text('item') }] : [];
        m.patients.push({ sym: p, byPhone: phone });
        for (const it of items) m.items.push({ sym: it.id, patient: p });
        return { kind, id: p, firstName: rng.pick(FIRST), lastName: rng.pick(LAST), complaint: text('complaint'), city: 'Rigtown', specialty: rng.pick(['S1', 'S2', null]), items };
      }
      case 'patient.edit':
        return { kind, id: patient(), fields: { [rng.pick(['chief_complaint', 'city', 'occupation'])]: text('edit') } };
      case 'dashboard.edit':
        return rng.chance(0.5)
          ? { kind, id: patient(), fields: { priority: rng.pick(PRIORITIES) } }
          : rng.chance(0.5)
            ? { kind, id: patient(), fields: { status: rng.pick(STATUSES) } }
            : { kind, id: patient(), fields: { dashboard_notes: text('board') } };
      case 'note.create': {
        const n = sym('n');
        const p = patient();
        m.notes.push({ sym: n, patient: p, phone });
        return { kind, id: n, patientId: p, text: text('note'), draft: rng.chance(0.3) };
      }
      case 'note.edit':
        return m.notes.length ? { kind, id: rng.pick(m.notes).sym, text: text('note edit') } : writeFor(phone);
      case 'note.publish':
        return m.notes.length ? { kind, id: rng.pick(m.notes).sym } : writeFor(phone);
      case 'note.delete':
        return m.notes.length ? { kind, id: rng.pick(m.notes).sym } : writeFor(phone);
      case 'list.add': {
        const i = sym('i');
        const p = patient();
        m.items.push({ sym: i, patient: p });
        return { kind, id: i, patientId: p, listKind: rng.pick<ListKind>(['allergy', 'medication', 'problem']), text: text('item') };
      }
      case 'list.edit':
        return m.items.length ? { kind, id: rng.pick(m.items).sym, note: text('item note') } : writeFor(phone);
      case 'list.remove':
        return m.items.length ? { kind, id: rng.pick(m.items).sym } : writeFor(phone);
      case 'vitals.add': {
        const p = patient();
        const enc = sym('e');
        const ids = [enc, sym('v'), sym('v')];
        m.vitals.push({ sym: ids[1], patient: p, enc });
        return { kind, patientId: p, ids, heartRate: rng.int(50, 120), ...(rng.chance(0.4) ? { systolic: rng.int(95, 150), diastolic: rng.int(55, 95) } : {}) };
      }
      case 'vital.remove':
        return m.vitals.length ? { kind, id: rng.pick(m.vitals).sym } : writeFor(phone);
      case 'visit.remove':
        return m.vitals.length ? { kind, id: rng.pick(m.vitals).enc } : writeFor(phone);
      case 'team.join':
        return { kind, id: sym('t'), patientId: patient(), role: rng.pick(TEAM_ROLES), lead: rng.chance(0.5) };
      case 'team.leave':
        return { kind, patientId: patient() };
      case 'team.yield':
        return { kind, patientId: patient() };
      default:
        return { kind: 'linkcode.create', id: sym('link'), patientId: patient(), code: `RIG${rng.int(100000, 999999)}` };
    }
  };
  const apiFor = (as: Role): ApiOp => {
    const kind = rng.weighted<string>([
      ['api.patient.create', 3], ['api.patient.edit', 8], ['api.patient.specialties', 6], ['api.note.save', 5],
      ['api.list.add', 4], ['api.list.edit', 2], ['api.team.join', 4], ['api.team.leave', 2], ['api.look.start', 4],
      ['api.medorder.create', 2], ['api.rx.create', 2], ['api.message.send', 3], ['api.settings.set', 2],
    ].filter(([k]) => !without.has(k as string)) as [string, number][]);
    switch (kind) {
      case 'api.patient.create': {
        const p = sym('p');
        m.patients.push({ sym: p });
        return { kind, id: p, firstName: rng.pick(FIRST), lastName: rng.pick(LAST), specialty: rng.pick(['S1', 'S2', null]) };
      }
      case 'api.patient.edit': {
        const field = rng.pick(['status', 'status', 'priority', 'dashboardNotes', 'chiefComplaint']);
        const value = field === 'status' ? rng.pick(STATUSES) : field === 'priority' ? rng.pick(PRIORITIES) : text('web edit');
        return { kind, id: patient(), fields: { [field]: value } };
      }
      case 'api.patient.specialties':
        return { kind, id: patient(), specialties: rng.pick([['S1'], ['S2'], ['S1', 'S2'], []]) };
      case 'api.note.save': {
        const existing = m.notes.length && rng.chance(0.5) ? rng.pick(m.notes) : null;
        if (existing) return { kind, id: existing.sym, patientId: existing.patient, text: text('web note edit'), draft: false };
        const n = sym('n');
        const p = patient();
        m.notes.push({ sym: n, patient: p });
        return { kind, id: n, patientId: p, text: text('web note'), draft: false };
      }
      case 'api.list.add': {
        const i = sym('i');
        const p = patient();
        m.items.push({ sym: i, patient: p });
        return { kind, id: i, patientId: p, listKind: rng.pick<ListKind>(['allergy', 'medication', 'problem']), text: text('web item') };
      }
      case 'api.list.edit': {
        if (!m.items.length) return apiFor(as);
        const it = rng.pick(m.items);
        return { kind, id: it.sym, patientId: it.patient, note: text('web item note') };
      }
      case 'api.team.join':
        return { kind, id: sym('t'), patientId: patient(), role: rng.pick(TEAM_ROLES), lead: rng.chance(0.5) };
      case 'api.team.leave':
        return { kind, patientId: patient() };
      case 'api.look.start':
        return { kind, patientId: patient(), reason: text('look') };
      case 'api.medorder.create':
        return { kind, patientId: patient(), text: text('med') };
      case 'api.rx.create':
        return { kind, patientId: patient(), text: text('rx') };
      case 'api.message.send':
        return { kind, to: rng.pick(phones.filter((r) => r !== as && r !== 'pending')), text: text('msg') };
      default:
        return { kind: 'api.settings.set', field: 'unitSystem', value: rng.pick(['metric', 'imperial']) };
    }
  };

  let approved = false;
  let denied = false;
  let signedOutPhones = false;
  let serviceCut = false;
  let webDown = false;
  let betaOn = true;

  // --- The anesthesia record (only with options.anesthesia) ---------------------------------
  const cases: { sym: string; patient: string; phone: number }[] = [];
  const entries: { sym: string; caseSym: string; table: AnesEntryTable }[] = [];
  const isDoctor = (r: Role) => ROLE_FACTS[r].accountType === 'Doctor' && r !== 'pending';
  // The setup patients: $p1 and $p3 in S1 (doctors A and C), $p2 in S2 (doctor B).
  const patientFor = (r: Role) => (ROLE_FACTS[r].specialty === 'S2' ? m.patients[1].sym : rng.pick([m.patients[0].sym, m.patients[2].sym]));
  const staffPeople = phones.filter((r) => r !== 'pending');
  const anesFor = (phone: number): WriteOp | null => {
    const role = m.on[phone];
    if (!cases.length || rng.chance(0.2)) {
      if (!isDoctor(role)) return null;
      const id = sym('c');
      const mode = rng.pick<AnesMode>(['provider', 'surgeon_led', 'local_only']);
      const staff: { id: string; role: AnesStaffRole; who: Role }[] = [{ id: sym('s'), role: 'surgeon', who: role }];
      if (mode === 'provider') staff.push({ id: sym('s'), role: 'anesthesia_provider', who: rng.pick(staffPeople) });
      if (mode === 'surgeon_led') staff.push({ id: sym('s'), role: 'watcher', who: rng.pick(staffPeople) });
      const p = patientFor(role);
      cases.push({ sym: id, patient: p, phone });
      return { kind: 'anes.start', id, patientId: p, mode, operation: text('operation'), staff };
    }
    // Mostly a case this phone started (and so charts): other phones see it read-only.
    const own = cases.filter((x) => x.phone === phone);
    const c = own.length && rng.chance(0.8) ? rng.pick(own) : rng.pick(cases);
    const mine = entries.filter((e) => e.caseSym === c.sym);
    const kind = rng.weighted<string>([['entry', 12], ['strike', 2], ['correct', 2], ['sign', 2], ['take', 2], ['handover', 1]]);
    if ((kind === 'strike' || kind === 'correct') && mine.length) {
      const old = rng.pick(mine);
      if (kind === 'strike') return { kind: 'anes.strike', id: old.sym, caseId: c.sym, table: old.table };
      const id = sym('x');
      entries.push({ sym: id, caseSym: c.sym, table: old.table });
      return { kind: 'anes.entry', id, caseId: c.sym, table: old.table, replaces: old.sym };
    }
    if (kind === 'sign') return { kind: 'anes.sign', caseId: c.sym };
    if (kind === 'take') return { kind: 'anes.take', caseId: c.sym };
    if (kind === 'handover') return { kind: 'anes.handover', caseId: c.sym, to: rng.pick(staffPeople), staffId: sym('s') };
    const table = rng.weighted<AnesEntryTable>([['readings', 4], ['doses', 3], ['events', 3], ['fluids', 1], ['checklists', 1], ['controlledDrugs', 1]]);
    const id = sym('x');
    entries.push({ sym: id, caseSym: c.sym, table });
    return {
      kind: 'anes.entry',
      id,
      caseId: c.sym,
      table,
      ...(table === 'events' ? { step: rng.pick(['anesthesia_start', 'induction', 'incision', 'surgery_end', 'note', 'anesthesia_end']) } : {}),
      ...(rng.chance(0.2) ? { minutesAgo: rng.int(1, 30) } : {}),
    };
  };

  const total = options.steps ?? rng.int(28, 46);
  const kinds: [string, number][] = ([
    ['write', 46], ['api', 16], ['phoneApi', 5], ['offline', 7], ['online', 9], ['fault', 6], ['kill', 2],
    ['approve', 2], ['deny', 2], ['signOutPhones', 1], ['service', 2], ['webApi', 2], ['settle', 4],
    ['conflict', 3], ['signOut', 2], ['foreign', 2], ['switchType', 1],
    ...(options.anesthesia ? ([['anes', 30], ['anesWeb', 3], ['anesBeta', 1]] as [string, number][]) : []),
  ] as [string, number][]).filter(([k]) => !without.has(k));

  for (let i = 0; i < total; i++) {
    const kind = rng.weighted(kinds);
    const up = usable();
    switch (kind) {
      case 'write':
        if (up.length) {
          const phone = rng.pick(up);
          steps.push({ do: 'write', phone, op: writeFor(phone) });
        }
        break;
      case 'api':
        if (!webDown) {
          const as = rng.pick(web);
          steps.push({ do: 'api', as, op: apiFor(as) });
        }
        break;
      case 'phoneApi': {
        // The phone's own online-only screens: a specialty change, a look, a setting.
        const on = online();
        if (on.length && !webDown) {
          const phone = rng.pick(on);
          const op: ApiOp = rng.chance(0.4)
            ? { kind: 'api.look.start', patientId: patient(), reason: text('look') }
            : rng.chance(0.5)
              ? { kind: 'api.patient.specialties', id: patient(), specialties: rng.pick([['S1'], ['S2'], []]) }
              : { kind: 'api.settings.set', field: 'unitSystem', value: rng.pick(['metric', 'imperial']) };
          steps.push({ do: 'api', phone, op });
        }
        break;
      }
      case 'offline': {
        const on = online();
        if (on.length) {
          const phone = rng.pick(on);
          m.offline.add(phone);
          // Usually both; sometimes only the API (the stream still arrives) or only the stream.
          const which = rng.weighted<[boolean, boolean]>([[[true, true], 6], [[true, false], 2], [[false, true], 1]]);
          steps.push({ do: 'net', phone, ...(which[0] ? { api: 'down' as const } : {}), ...(which[1] ? { sync: 'down' as const } : {}) });
        }
        break;
      }
      case 'online': {
        const off = rng.shuffle([...m.offline].filter((p) => !m.dead.has(p)));
        if (off.length) {
          // One or all of them, in the seed's order.
          const back = rng.chance(0.5) ? off : off.slice(0, 1);
          for (const phone of back) {
            m.offline.delete(phone);
            steps.push({ do: 'net', phone, api: 'up', sync: 'up' });
          }
        }
        break;
      }
      case 'fault':
        if (up.length) {
          const phone = rng.pick(up);
          const f = rng.weighted<Step>([
            [{ do: 'fault', phone, kind: 'loseAnswer', count: 1 }, 5],
            [{ do: 'fault', phone, kind: 'status', status: 503, count: rng.int(1, 3) }, 3],
            [{ do: 'fault', phone, kind: 'status', status: 500, count: 1 }, 2],
            [{ do: 'fault', phone, kind: 'status', status: 400, count: 1 }, 2],
            [{ do: 'fault', phone, kind: 'status', status: 401, count: 1 }, 1],
          ]);
          steps.push(f);
        }
        break;
      case 'kill':
        if (up.length) {
          const phone = rng.pick(up);
          steps.push({ do: 'kill', phone });
          if (rng.chance(0.5)) steps.push({ do: 'api', as: 'admin', op: apiFor('admin') });
          steps.push({ do: 'restart', phone });
          m.offline.delete(phone);
        }
        break;
      case 'approve':
        if (!approved && phones.includes('pending') && !webDown) {
          approved = true;
          steps.push({ do: 'api', as: 'admin', op: { kind: 'admin.approve', who: 'pending' } });
          m.on = m.on.map((r) => (r === 'pending' ? 'doctorB' : r)); // approved: writes like any doctor
        }
        break;
      case 'deny':
        if (!denied && phones.includes('leaver') && i > total / 3 && !webDown) {
          denied = true;
          steps.push({ do: 'api', as: 'admin', op: { kind: 'admin.deny', who: 'leaver' } });
        }
        break;
      case 'signOutPhones':
        if (!signedOutPhones && !webDown) {
          signedOutPhones = true;
          steps.push({ do: 'api', as: 'admin', op: { kind: 'admin.signOutPhones', who: rng.pick(['doctorA', 'doctorB'] as Role[]) } });
        }
        break;
      case 'service':
        steps.push({ do: 'syncService', state: serviceCut ? 'back' : 'cut' });
        serviceCut = !serviceCut;
        break;
      case 'webApi':
        steps.push({ do: 'webApi', state: webDown ? 'up' : 'down' });
        webDown = !webDown;
        break;
      case 'settle':
        if (!serviceCut && !webDown) steps.push({ do: 'settle' });
        break;
      case 'conflict': {
        // The same row edited on two offline phones and on the web, then back in the seed's order.
        const on = online();
        if (on.length >= 2 && !webDown) {
          const [a, b] = rng.shuffle(on);
          const p = m.patients[rng.int(0, Math.min(2, m.patients.length - 1))].sym;
          steps.push({ do: 'net', phone: a, api: 'down', sync: 'down' }, { do: 'net', phone: b, api: 'down', sync: 'down' });
          if (rng.chance(0.5)) {
            steps.push({ do: 'write', phone: a, op: { kind: 'dashboard.edit', id: p, fields: { priority: rng.pick(PRIORITIES) } } });
            steps.push({ do: 'write', phone: b, op: { kind: 'dashboard.edit', id: p, fields: { priority: rng.pick(PRIORITIES) } } });
            steps.push({ do: 'api', as: 'admin', op: { kind: 'api.patient.edit', id: p, fields: { priority: rng.pick(PRIORITIES) } } });
          } else {
            steps.push({ do: 'write', phone: a, op: { kind: 'team.join', id: sym('t'), patientId: p, role: 'surgeon', lead: true } });
            steps.push({ do: 'write', phone: b, op: { kind: 'team.join', id: sym('t'), patientId: p, role: 'surgeon', lead: true } });
          }
          for (const phone of rng.shuffle([a, b])) steps.push({ do: 'net', phone, api: 'up', sync: 'up' });
        }
        break;
      }
      case 'signOut':
        if (up.length) {
          const phone = rng.pick(up);
          const remove = rng.chance(0.5);
          const unsent = rng.pick(['send', 'discard', 'cancel'] as const);
          steps.push({ do: 'signOut', phone, remove, unsent });
          // Back in as the same person, or as someone else (an account switch on one phone).
          const as = rng.chance(0.6) ? phones[phone] : rng.pick(['doctorA', 'doctorB', 'triage'] as Role[]);
          steps.push({ do: 'signIn', phone, as, unsent: rng.pick(['send', 'discard', 'cancel'] as const) });
          if (as !== 'pending') m.on[phone] = as;
        }
        break;
      case 'foreign':
        if (up.length) steps.push({ do: 'queueForeign', phone: rng.pick(up), count: rng.int(1, 3) });
        break;
      case 'switchType':
        if (up.length) steps.push({ do: 'switchType', phone: rng.pick(up) });
        break;
      case 'anes':
        if (up.length) {
          // Mostly the phone that started the latest case, so entries land where they are offered.
          const last = cases[cases.length - 1];
          const phone = last && up.includes(last.phone) && rng.chance(0.6) ? last.phone : rng.pick(up);
          const op = anesFor(phone);
          if (op) steps.push({ do: 'write', phone, op });
        }
        break;
      case 'anesWeb':
        // Doctor B writes the assessment before a case on the web, for the S2 patient.
        if (!webDown) {
          const p = m.patients[1].sym;
          const c = cases.find((x) => x.patient === p);
          steps.push({ do: 'api', as: 'doctorB', op: { kind: 'api.anes.assessment', id: sym('as'), patientId: p, ...(c && rng.chance(0.5) ? { caseId: c.sym } : {}), asaClass: rng.int(1, 4) } });
        }
        break;
      case 'anesBeta':
        if (!webDown) {
          betaOn = !betaOn;
          steps.push({ do: 'api', as: 'admin', op: { kind: 'admin.beta', key: 'anesthesia_record', enabled: betaOn } });
        }
        break;
    }
  }

  // Closing: everything back, then settle.
  if (serviceCut) steps.push({ do: 'syncService', state: 'back' });
  if (webDown) steps.push({ do: 'webApi', state: 'up' });
  if (!betaOn) steps.push({ do: 'api', as: 'admin', op: { kind: 'admin.beta', key: 'anesthesia_record', enabled: true } });
  for (const phone of rng.shuffle([...m.offline])) steps.push({ do: 'net', phone, api: 'up', sync: 'up' });
  steps.push({ do: 'settle' });

  return { v: 1, name: options.anesthesia ? `anes-${seed}` : `seed-${seed}`, seed, phones, web, steps };
}

/** A stable text form, for comparing two generations of the same seed. */
export function scenarioText(s: Scenario): string {
  return JSON.stringify(s);
}
