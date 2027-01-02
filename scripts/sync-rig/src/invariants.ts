// scripts/sync-rig/src/invariants.ts
// What must hold when a scenario has settled. Every check compares what phones hold and what
// people were told with what the server has; none of them re-derives a rule of the app.
//
//  1 old-equals-fresh   a phone that lived through the scenario holds what a brand-new phone
//                       of the same account holds
//  2 nothing-vanished   every local write is on the server, or the person was told, or it is
//                       still queued
//  3 no-duplicates      nothing was made twice
//  4 access             a phone holds exactly the charts the server lets its account open
//  5 shared-queue       rows of other features are still in the offline queue
//  6 parents-first      no child reached the server before its parent; no orphans
//  7 no-server-errors   the server never answered 5xx
//  8 queue-drains       an online phone with a session does not keep unsent changes
//  9 anesthesia         the record's own rules: a signed case takes addenda only, and a change
//                       of who is charting is recorded by an event
import type { PhoneDriver, PhoneRead, QueueEntry, Told } from './driver';
import type { HttpLog } from './phone/net';
import type { LocalWrite } from './phone/writes';
import type { JournalEntry, PhoneSlot, RunContext } from './runner';
import type { Role } from './scenario';
import { WebUser } from './server';
import { pg } from './stack';

export interface Violation {
  /** Which invariant ("1 old-equals-fresh" …) or "rig" for a failure of the rig itself. */
  invariant: string;
  what: string;
  /** A short label that is the same for every seed that fails this way (for grouping). */
  cause?: string;
  detail?: unknown;
}

type Tables = Record<string, Record<string, unknown>[]>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Tables whose rows belong to one chart (they carry `patient_id` and follow chart access). */
const CHART_TABLES = [
  'notes', 'note_edits', 'patient_media', 'patient_list_items', 'patient_encounters', 'patient_observations',
  'med_orders', 'rx_orders', 'rx_order_items', 'video_call_sessions', 'surgical_cases',
  'case_staff', 'case_events', 'case_doses', 'case_fluids', 'case_readings', 'case_checklist',
  'case_controlled_drugs', 'anesthesia_assessments',
];

/** The anesthesia record's entry tables (each row belongs to one case). */
const ANES_ENTRY_TABLES = ['case_events', 'case_doses', 'case_fluids', 'case_readings', 'case_checklist', 'case_controlled_drugs'];

function canon(value: unknown): string {
  if (value === null || value === undefined) return '∅';
  if (typeof value === 'number' || typeof value === 'boolean') return String(Number(value));
  if (value instanceof Date) return value.toISOString();
  // jsonb from the database arrives as an object; a phone holds it as JSON text.
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^[[{]/.test(text.trim())) {
    try {
      const sort = (v: any): any =>
        Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])])) : v;
      return JSON.stringify(sort(JSON.parse(text)));
    } catch {
      // not JSON after all
    }
  }
  return text;
}

function byId(rows: Record<string, unknown>[] | undefined): Map<string, Record<string, unknown>> {
  return new Map((rows ?? []).map((r) => [String(r.id), r]));
}

/** Rows that differ between two phones' copies of the synced tables. */
export function diffTables(a: Tables, b: Tables, skip: Set<string>, aName = 'old', bName = 'fresh'): string[] {
  const out: string[] = [];
  for (const table of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const left = byId(a[table]);
    const right = byId(b[table]);
    for (const id of new Set([...left.keys(), ...right.keys()])) {
      // patient_list rows upload as patients rows: either name covers both.
      if (skip.has(`${table}:${id}`) || (table === 'patient_list' && skip.has(`patients:${id}`))) continue;
      const l = left.get(id);
      const r = right.get(id);
      if (!l) out.push(`${table}/${id}: only on the ${bName} phone`);
      else if (!r) out.push(`${table}/${id}: only on the ${aName} phone`);
      else {
        const cols = [...new Set([...Object.keys(l), ...Object.keys(r)])].filter((c) => canon(l[c]) !== canon(r[c]));
        if (cols.length) out.push(`${table}/${id}: differs in ${cols.join(', ')}`);
      }
    }
  }
  return out;
}

const queueKeys = (queue: QueueEntry[] | undefined) => new Set((queue ?? []).map((q) => `${q.table === 'patient_list' ? 'patients' : q.table}:${q.id}`));

const route = (path: string) =>
  path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '{id}').replace(/\?.*$/, '');

interface PhoneEnd {
  slot: PhoneSlot;
  read: PhoneRead;
  disk?: { exists?: boolean; tables?: Tables; queue?: QueueEntry[] };
}

export async function checkInvariants(ctx: RunContext): Promise<Violation[]> {
  const v: Violation[] = [];
  const { stack, slots, journal, set } = ctx;
  const account = (role: Role) => set.accounts[role]!;

  // --- The end state of every phone --------------------------------------------------------
  const ends: PhoneEnd[] = [];
  for (const slot of slots) {
    const read = await slot.driver.read();
    slot.http.push(...read.http);
    const end: PhoneEnd = { slot, read };
    if (!read.dbOpen) end.disk = await slot.driver.peekDisk().catch(() => ({}));
    ends.push(end);
  }

  // --- 1. An old phone equals a fresh phone -------------------------------------------------
  const freshTables = new Map<Role, Tables>();
  await Promise.all(ends.map((end) => (end.slot.role && end.read.dbOpen && end.read.authorized ? ctx.fresh(end.slot.role) : null)));
  for (const end of ends) {
    const role = end.slot.role;
    if (!role || !end.read.dbOpen || !end.read.authorized) continue;
    const freshPhone = await ctx.fresh(role);
    if (!freshPhone) continue; // an account that can no longer sign in: see the access check
    const deadline = Date.now() + ctx.settleMs;
    let diff: string[] = [];
    let last = end.read;
    for (;;) {
      const f = await freshPhone.read();
      last = await end.slot.driver.read();
      end.slot.http.push(...last.http);
      diff = diffTables(last.tables ?? {}, f.tables ?? {}, queueKeys(last.queue));
      freshTables.set(role, f.tables ?? {});
      if (diff.length === 0 || Date.now() > deadline) break;
      await sleep(400);
    }
    end.read = { ...last, http: [], told: last.told };
    if (diff.length) {
      v.push({
        invariant: '1 old-equals-fresh',
        what: `phone${end.slot.i} (${role}) differs from a new phone of the same account in ${diff.length} row(s)`,
        cause: `1 old-equals-fresh | ${[...new Set(diff.map((d) => `${d.split('/')[0]}: ${d.split(': ')[1].replace(/ in .*/, '')}`))].sort().join('; ')}`,
        detail: diff.slice(0, 12),
      });
    }
  }

  // --- 2. Nothing vanished quietly ----------------------------------------------------------
  const allWrites: { j: JournalEntry; w: LocalWrite }[] = [];
  for (const j of journal) {
    if (j.write?.applied) for (const w of j.write.writes) allWrites.push({ j, w });
    if (j.api && j.api.status >= 200 && j.api.status < 300) for (const w of j.api.writes) allWrites.push({ j, w });
  }
  const valuesWritten = new Map<string, Set<string>>();
  // The same, but only what edits wrote: a row's create is sent before any edit of it can
  // reach the server, so the create's value must not be what is left after a later edit.
  const valuesEdited = new Map<string, Set<string>>();
  for (const { w } of allWrites) {
    for (const [col, value] of Object.entries(w.cols)) {
      const key = `${w.table}:${w.id}:${col}`;
      if (!valuesWritten.has(key)) valuesWritten.set(key, new Set());
      valuesWritten.get(key)!.add(canon(value));
      if (w.kind === 'insert') continue;
      if (!valuesEdited.has(key)) valuesEdited.set(key, new Set());
      valuesEdited.get(key)!.add(canon(value));
    }
  }
  const deleted = new Set(allWrites.filter(({ w }) => w.kind === 'delete').map(({ w }) => `${w.table}:${w.id}`));
  const deletedPatients = new Set(allWrites.filter(({ w }) => w.kind === 'delete' && w.table === 'patients').map(({ w }) => w.id));

  // What the server kept is read from its database: phones do not get rows the sync rules
  // leave out (a removed list entry, a member who left).
  const serverRow = async (w: LocalWrite): Promise<Record<string, unknown> | null> => {
    if (w.table === 'patient_care_team' && w.kind === 'insert') {
      // Joining again re-opens the person's earlier row instead of making the phone's new one.
      const rows = await pg(stack, 'select * from patient_care_team where patient_id::text = $1 and user_id::text = $2 and removed_at is null', [w.patientId, w.cols.user_id]);
      return rows[0] ?? null;
    }
    const rows = await pg(stack, `select * from "${w.table}" where id::text = $1`, [w.id]);
    return rows[0] ?? null;
  };
  // Joins of a care team after a given step, by patient and person: a later join re-opens
  // the row a leave closed.
  const joins = journal.flatMap((j) => {
    const applied = j.write?.applied || (j.api && j.api.status >= 200 && j.api.status < 300);
    const kind = j.op?.kind;
    if (!applied || (kind !== 'team.join' && kind !== 'api.team.join')) return [];
    return [{ n: j.n, key: `${(j.op as { patientId: string }).patientId}:${j.userId}` }];
  });
  const onServer = async (w: LocalWrite, j: JournalEntry): Promise<string | null> => {
    if (w.patientId && deletedPatients.has(w.patientId)) return null; // the chart was deleted later
    const row = await serverRow(w);
    if (w.kind === 'delete') {
      if (!row || row.removed_at || row.status === 'entered_in_error') return null;
      // Someone wrote the row again after the delete (the server creates a note it is sent
      // and does not know, which is how a phone's whole-note resend works).
      if (allWrites.some(({ j: x, w: y }) => x.n > j.n && y.table === w.table && y.id === w.id && y.kind !== 'delete')) return null;
      if (w.table === 'patient_care_team') {
        if (joins.some((x) => x.n > j.n && x.key === `${w.patientId}:${j.userId}`)) return null;
        // The server puts whoever edits a chart on its care team: the person's own later edit
        // of this chart undoes their leave.
        const touchedLater = journal.some(
          (x) => x.n > j.n && x.userId === j.userId && x.op && JSON.stringify(x.op).includes(String(w.patientId)) && (x.write?.applied || (x.api?.status ?? 0) >= 200),
        );
        if (touchedLater) return null;
      }
      return 'the row is still on the server';
    }
    if (deleted.has(`${w.table}:${w.id}`)) return null; // someone deleted the row later
    // An account the admin denied later is taken off its care teams by the server.
    if (!row && w.table === 'patient_care_team' && ctx.deniedUsers.has(String(w.cols.user_id ?? j.userId))) return null;
    // The person left that team later (on any device): the join is not lost, it was undone.
    if (!row && w.table === 'patient_care_team' && w.kind === 'insert') {
      const leftLater = journal.some(
        (x) => x.n > j.n && x.userId === j.userId && (x.op?.kind === 'team.leave' || x.op?.kind === 'api.team.leave') &&
          (x.op as { patientId: string }).patientId === w.patientId && (x.write?.applied || ((x.api?.status ?? 0) >= 200 && (x.api?.status ?? 0) < 300)),
      );
      if (leftLater) return null;
    }
    if (!row) return 'the row is not on the server';
    // The same person joined that team again later (another device, another role): that join
    // decides what the row says.
    if (w.table === 'patient_care_team' && w.kind === 'insert' && joins.some((x) => x.n > j.n && x.key === `${w.patientId}:${j.userId}`)) return null;
    // A publish that was kept is not undone: only a later write that made the note a draft may
    // open it again (a first save sent again after the publish is not later).
    if (w.table === 'notes' && w.kind === 'update' && canon(w.cols.draft) === '0' && canon(row.draft) === '1') {
      const openedLater = allWrites.some(({ j: x, w: y }) => x.n > j.n && y.table === 'notes' && y.id === w.id && canon(y.cols.draft) === '1');
      if (!openedLater) return 'the note on the server is a draft again (a kept publish was undone)';
    }
    for (const [col, value] of Object.entries(w.cols)) {
      const have = canon(row[col]);
      if (have === canon(value)) continue;
      // Someone else wrote this column too, and the server holds one of the written values.
      const key = `${w.table}:${w.id}:${col}`;
      if (valuesWritten.get(key)?.has(have)) {
        // An edit lost to the row's own create: seen when the create is sent again after the edit.
        if (w.kind === 'update' && !valuesEdited.get(key)?.has(have)) return `${col} on the server is back to what the row's create said (a later edit of it was lost)`;
        continue;
      }
      return `${col} on the server is not what was written (and not what anyone else wrote)`;
    }
    return null;
  };

  const missing = async (): Promise<{ j: JournalEntry; w: LocalWrite; why: string; fate: string }[]> => {
    const out: { j: JournalEntry; w: LocalWrite; why: string; fate: string }[] = [];
    for (const { j, w } of allWrites) {
      const why = await onServer(w, j);
      if (!why) continue;
      let fate = 'vanished';
      if (j.actor.startsWith('phone:')) {
        const end = ends[Number(j.actor.slice(6))];
        const queue = end.read.queue ?? end.disk?.queue ?? [];
        const told: Told[] = end.read.told ?? [];
        if (queueKeys(queue).has(`${w.table}:${w.id}`)) fate = 'queued';
        else if (told.some((t) => t.kind === 'refusal' && t.recordId === w.id)) fate = 'told';
        // The person was asked about unsent changes after this write and chose to discard them.
        else if (told.some((t) => t.kind === 'alert' && t.pressed === 'Discard' && t.at >= j.at)) fate = 'told';
        // A child of a refused row (its patient was refused): the refusal of the parent says so.
        else if (w.patientId && told.some((t) => t.kind === 'refusal' && t.recordId === w.patientId)) fate = 'told';
        // The anesthesia record keeps a change the server refused for good in anesthesia_unsent;
        // the case shows it as "Not on the server" (anesthesiaUpload.ts `hold`).
        else if ((end.read.unsent ?? []).some((u) => u.row_id === w.id)) fate = 'told';
      }
      out.push({ j, w, why, fate });
    }
    return out;
  };
  let gone = await missing();
  for (const until = Date.now() + 8000; gone.some((g) => g.fate === 'vanished') && Date.now() < until; ) {
    await sleep(500);
    gone = await missing();
  }
  for (const g of gone) {
    if (g.fate === 'vanished') {
      // The last answer this phone got for a request that carried the row's id.
      let answer = g.j.api ? `the API answered ${g.j.api.status}` : 'no request carried its id';
      if (g.j.actor.startsWith('phone:') && !g.j.api) {
        const sent = slots[Number(g.j.actor.slice(6))].http.filter((h) => h.ids.includes(g.w.id) && !h.offline && h.status !== 0);
        const last = sent[sent.length - 1];
        if (last) answer = `last answer ${last.status}${last.injected ? ' (made by the rig)' : ''}`;
        // Never sent, and the person signed out of that phone afterwards: an upload that was
        // under way when the session's token went is one way to get here.
        else if (journal.some((x) => x.n > g.j.n && x.actor === g.j.actor && x.step.do === 'signOut' && (x.result as { status?: string })?.status === 'ok')) {
          answer = 'never sent, the person signed out later';
        }
      }
      v.push({
        invariant: '2 nothing-vanished',
        what: `${g.j.actor} ${g.j.op?.kind}: ${g.w.kind} of ${g.w.table} was not kept, and nobody was told (${g.why}; ${answer})`,
        cause: `2 nothing-vanished | ${g.j.op?.kind} | ${g.why.replace(/^\w+ on the server/, 'a column on the server')} | ${answer.replace(/ \(made by the rig\)/, '')}`,
        detail: { step: g.j.n, table: g.w.table, id: g.w.id, columns: Object.keys(g.w.cols), api: g.j.api?.status },
      });
    }
  }

  // --- 8. The queue drains ------------------------------------------------------------------
  for (const end of ends) {
    const { read, slot } = end;
    if (read.dbOpen && read.authorized && read.signedIn && (read.queue?.length ?? 0) > 0) {
      const head = read.queue![0];
      v.push({
        invariant: '8 queue-drains',
        what: `phone${slot.i} (${slot.role}) is online and signed in but still holds ${read.queue!.length} unsent change(s); the first is ${head.op} ${head.table}`,
        cause: `8 queue-drains | ${head.op} ${head.table}`,
        detail: { uploadError: read.uploadError, queue: read.queue!.slice(0, 6).map((q) => `${q.op} ${q.table}/${q.id}`) },
      });
    }
  }

  // --- 3. No duplicates ---------------------------------------------------------------------
  const ourPatients = [...ctx.ids].filter(([s]) => s.startsWith('$p')).map(([, id]) => id);
  if (ourPatients.length) {
    const twiceOnTeam = await pg(stack,
      `select patient_id, user_id, count(*)::int as n from patient_care_team
       where removed_at is null and patient_id = any($1::uuid[]) group by 1, 2 having count(*) > 1`, [ourPatients]);
    for (const r of twiceOnTeam) v.push({ invariant: '3 no-duplicates', what: `one person is on a care team ${r.n} times`, cause: '3 no-duplicates | twice on a care team', detail: r });
    const createdTwice = await pg(stack,
      `select note_id, count(*)::int as n from note_edits
       where edit_type = 'created' and patient_id = any($1::uuid[]) group by 1 having count(*) > 1`, [ourPatients]);
    for (const r of createdTwice) v.push({ invariant: '3 no-duplicates', what: `a note has ${r.n} "created" history entries`, detail: r });

    // Rows on our patients that no step asked for: a retry that made a second row shows here.
    const known = new Set([...ctx.ids.values()]);
    // (Not patient_care_team: the server puts a patient's creator on the team by itself.)
    for (const [table, where] of [
      ['patient_list_items', ''], ['patient_encounters', ''], ['patient_observations', ''], ['notes', ''],
    ] as const) {
      const rows = await pg<{ id: string; patient_id: string }>(stack,
        `select id::text, patient_id::text from ${table} where patient_id = any($1::uuid[]) ${where}`, [ourPatients]);
      let extra = rows.filter((r) => !known.has(r.id));
      if (table === 'patient_encounters' && extra.length) {
        // A vital whose visit the server refused is filed in a visit the server makes
        // (visitUpload.ts): such a visit holds a vital of this scenario.
        const filed = await pg<{ encounter_id: string }>(stack,
          `select distinct encounter_id::text from patient_observations where id::text = any($1::text[]) and encounter_id is not null`, [[...known]]);
        const holdsOurs = new Set(filed.map((r) => r.encounter_id));
        extra = extra.filter((r) => !holdsOurs.has(r.id));
      }
      if (extra.length) {
        v.push({
          invariant: '3 no-duplicates',
          what: `${extra.length} row(s) in ${table} that no step of the scenario made`,
          detail: extra.slice(0, 6),
        });
      }
    }
    const codesAsked = journal.filter((j) => j.write?.applied && j.op?.kind === 'linkcode.create').length;
    const codes = await pg<{ n: number }>(stack,
      `select count(*)::int as n from telegram_link_codes where patient_id = any($1::uuid[])`, [ourPatients]);
    if ((codes[0]?.n ?? 0) > codesAsked) {
      v.push({ invariant: '3 no-duplicates', what: `${codes[0].n} Telegram link codes on the server for ${codesAsked} made on phones` });
    }
    // One "new patient" notice per patient: a create that is sent twice must not tell triage twice.
    const noticedTwice = await pg<{ patient_id: string; n: number }>(stack,
      `select patient_id::text, count(*)::int as n from notifications
       where patient_id = any($1::uuid[]) and message like 'New patient created:%' group by 1 having count(*) > 1`, [ourPatients]);
    for (const r of noticedTwice) {
      v.push({ invariant: '3 no-duplicates', what: `triage was told ${r.n} times that one patient is new`, cause: '3 no-duplicates | new patient notice sent again', detail: r });
    }
  }

  // --- 4. Access ------------------------------------------------------------------------------
  for (const end of ends) {
    const { slot, read } = end;
    const tables = read.tables ?? end.disk?.tables;
    if (!tables) continue;
    const role = slot.role;
    const held = new Set((tables.patients ?? []).map((r) => String(r.id)));
    if (!role || !read.signedIn) {
      // Nobody is signed in. What the file still holds is reported, not judged here.
      continue;
    }
    const userId = account(role).id;
    const scope = await pg<{ scope: string }>(stack, 'select scope from sync_scope where user_id = $1', [userId]);
    let allowed: Set<string>;
    if (scope[0]?.scope === 'all') {
      allowed = new Set((await pg<{ id: string }>(stack, 'select id::text from patients where demo_space is null')).map((r) => r.id));
    } else {
      allowed = new Set(
        (await pg<{ patient_id: string }>(stack,
          'select patient_id::text from patient_access where user_id = $1 and (look_until is null or look_until > now())', [userId],
        )).map((r) => r.patient_id),
      );
    }
    const pending = queueKeys(read.queue);
    const extra = [...held].filter((id) => !allowed.has(id) && !pending.has(`patients:${id}`));
    const lacking = [...allowed].filter((id) => !held.has(id));
    if (extra.length) {
      v.push({ invariant: '4 access', what: `phone${slot.i} (${role}) holds ${extra.length} chart(s) the server does not let this account open`, detail: extra.slice(0, 6) });
    }
    if (lacking.length && read.dbOpen && read.connected) {
      v.push({ invariant: '4 access', what: `phone${slot.i} (${role}) lacks ${lacking.length} chart(s) the server lets this account open`, detail: lacking.slice(0, 6) });
    }
    for (const table of CHART_TABLES) {
      const stray = (tables[table] ?? []).filter((r) => r.patient_id && !held.has(String(r.patient_id)) && !pending.has(`${table}:${r.id}`));
      if (stray.length) {
        v.push({ invariant: '4 access', what: `phone${slot.i} (${role}) holds ${stray.length} ${table} row(s) of charts it does not hold`, detail: stray.slice(0, 4).map((r) => r.id) });
      }
    }
    // The server's own access code, asked per chart of this scenario.
    const asUser = ctx.web.get(role) ?? new WebUser(stack, account(role));
    if (asUser && read.dbOpen && read.connected) {
      for (const id of ourPatients.slice(0, 12)) {
        if (deletedPatients.has(id)) continue;
        const status = await asUser.get(`/patient/${id}`);
        if (status === 200 && !held.has(id) && !pending.has(`patients:${id}`)) {
          v.push({ invariant: '4 access', what: `the server opens chart ${id} for ${role}, but phone${slot.i} does not hold it` });
        } else if ((status === 403 || status === 404) && held.has(id) && !pending.has(`patients:${id}`)) {
          // Named on an anesthesia case of this patient (it started it, charts it, or has a staff
          // row): the sync rules give such a person the chart (chart_sync_scope.sql), the chart
          // rule of the routes does not. Said apart, so findings.json can name exactly this.
          const named = await pg(stack,
            `select 1 from surgical_cases where patient_id = $1::uuid and (created_by_id = $2::uuid or charting_user_id = $2::uuid)
             union all select 1 from case_staff where patient_id = $1::uuid and user_id = $2::uuid and status <> 'entered_in_error' limit 1`,
            [id, userId]);
          v.push({
            invariant: '4 access',
            what: `the server refuses chart ${id} to ${role} (${status}), but phone${slot.i} holds it${named.length ? ' (the account is named on an anesthesia case of this patient)' : ''}`,
            cause: named.length ? '4 access | named on an anesthesia case: the phone holds the chart, the routes refuse it' : undefined,
          });
        }
      }
    }
  }

  // --- 5. The shared offline queue ------------------------------------------------------------
  for (const end of ends) {
    const { slot, read } = end;
    if (slot.foreignIds.length === 0) continue;
    const told: Told[] = read.told ?? [];
    // The person chose to delete this phone's data: the question covers everything unsent.
    const removedOnRequest = journal.some(
      (j) => j.actor === `phone:${slot.i}` && j.step.do === 'signOut' && (j.result as any)?.removed === true,
    );
    const clearedForAnother = told.some((t) => t.kind === 'alert' && t.pressed === 'Discard');
    const have = new Set([
      ...(read.offlineQueueRows ?? []).map((r) => r.id),
      // Held anesthesia changes (queueForeign with `held`), by the row they belong to.
      ...((read.unsent ?? []) as { row_id?: string }[]).map((r) => String(r.row_id)),
    ]);
    const lost = slot.foreignIds.filter((id) => !have.has(id));
    if (lost.length && !removedOnRequest && !clearedForAnother && read.dbOpen) {
      // Did another person sign in on this phone after the rows were queued?
      const mine = journal.filter((j) => j.actor === `phone:${slot.i}`);
      const queuedAt = mine.find((j) => j.step.do === 'queueForeign')?.n ?? 0;
      const people = new Set(mine.filter((j) => j.n >= queuedAt && j.step.do === 'signIn' && j.userId).map((j) => j.userId));
      const owner = [...mine].reverse().find((j) => j.n <= queuedAt && j.userId)?.userId;
      const switched = [...people].some((id) => id !== owner);
      v.push({
        invariant: '5 shared-queue',
        what: `phone${slot.i}: ${lost.length} of ${slot.foreignIds.length} queued or held rows of other features are gone from the phone${switched ? ' after another person signed in, and nobody was asked' : ''}`,
        cause: `5 shared-queue | ${switched ? 'another person signed in' : 'same person throughout'}`,
        detail: lost.slice(0, 6),
      });
    }
  }

  // --- 6. Parents first, no orphans -----------------------------------------------------------
  for (const slot of slots) {
    const made = journal
      .filter((j) => j.actor === `phone:${slot.i}` && j.write?.applied && j.op?.kind === 'patient.create')
      .map((j) => (j.op as { id: string }).id);
    for (const id of made) {
      // The first time the patient itself was sent and answered. (A patient the server then
      // refuses is said in the sync sheet; its rows get 404 afterwards, which is the right order.)
      const created = slot.http.find((h) => h.method === 'POST' && route(h.path) === '/api/patient' && h.ids.includes(id) && !h.offline && (h.status !== 0 || h.lost));
      const early = slot.http.filter((h) => h.path.includes(`/patient/${id}/`) && !h.offline && !h.injected && (!created || h.at < created.at));
      if (early.length) {
        v.push({
          invariant: '6 parents-first',
          what: `phone${slot.i} sent ${early.length} request(s) for rows of a patient before it sent the patient`,
          cause: `6 parents-first | ${[...new Set(early.map((h) => `${h.method} ${route(h.path)}`))].sort().join('; ')}`,
          detail: early.slice(0, 4).map((h) => `${h.method} ${route(h.path)} -> ${h.status}`),
        });
      }
    }
  }
  const orphanChecks: [string, string][] = [
    ['patient_observations without their visit', `select o.id::text from patient_observations o left join patient_encounters e on e.id = o.encounter_id where o.encounter_id is not null and e.id is null`],
    ['notes pointing at a visit that is not there', `select n.id::text from notes n left join patient_encounters e on e.id = n.encounter_id where n.encounter_id is not null and e.id is null`],
    ['note history without its note', `select x.id::text from note_edits x left join notes n on n.id = x.note_id where n.id is null`],
    ['list rows without their patient', `select i.id::text from patient_list_items i left join patients p on p.id = i.patient_id where p.id is null`],
    ['care team rows without their patient', `select t.id::text from patient_care_team t left join patients p on p.id = t.patient_id where p.id is null`],
    ...ANES_ENTRY_TABLES.concat('case_staff').map((t): [string, string] => [
      `${t} rows without their case`,
      `select x.id::text from ${t} x left join surgical_cases c on c.id = x.case_id where c.id is null`,
    ]),
  ];
  for (const [what, sql] of orphanChecks) {
    const rows = await pg<{ id: string }>(stack, `${sql} limit 5`).catch(() => []);
    if (rows.length) v.push({ invariant: '6 parents-first', what: `orphans on the server: ${what}`, detail: rows.map((r) => r.id) });
  }

  // --- 7. The server never answered 5xx -------------------------------------------------------
  const logs: [string, HttpLog[]][] = [
    ...slots.map((s) => [`phone${s.i}`, s.http] as [string, HttpLog[]]),
    ...[...ctx.web].map(([r, w]) => [`web:${r}`, w.http] as [string, HttpLog[]]),
  ];
  const errors = new Map<string, { n: number; who: Set<string> }>();
  for (const [who, list] of logs) {
    for (const h of list) {
      const status = h.lost ? h.realStatus ?? 0 : h.status;
      if (status < 500 || h.injected) continue;
      const key = `${h.method} ${route(h.path)} -> ${status}`;
      const e = errors.get(key) ?? { n: 0, who: new Set<string>() };
      e.n += 1;
      e.who.add(who);
      errors.set(key, e);
    }
  }
  for (const [key, e] of errors) {
    v.push({ invariant: '7 no-server-errors', what: `${key} (${e.n} time(s), from ${[...e.who].join(', ')})`, cause: `7 no-server-errors | ${key}` });
  }

  // --- 9. The anesthesia record's own rules (docs/features/anesthesia/contract.md) -------------
  const ourCases = [...ctx.ids].filter(([s]) => s.startsWith('$c')).map(([, id]) => id);
  if (ourCases.length) {
    const cases = await pg<Record<string, any>>(stack,
      `select id::text, status, signed_at, created_by_id::text as created_by, device_id, charting_user_id::text as charting_user,
              charting_device_id from surgical_cases where id = any($1::uuid[])`, [ourCases]);
    for (const c of cases) {
      // "A signed case": after the signature only addenda, no new staff rows. An entry typed at
      // or before the signature may arrive later without the flag. The server's own charting
      // events are not entries.
      if (c.status === 'signed' && c.signed_at) {
        for (const t of ANES_ENTRY_TABLES) {
          const late = await pg<{ id: string }>(stack,
            `select id::text from ${t} where case_id = $1::uuid and not coalesce(addendum, false) and entered_at > $2
             ${t === 'case_events' ? "and kind not like 'charting\\_%'" : ''} limit 5`, [c.id, c.signed_at]);
          if (late.length) {
            v.push({
              invariant: '9 anesthesia',
              what: `a signed case holds ${late.length} ${t} row(s) entered after the signature that are not addenda`,
              cause: `9 anesthesia | ${t} after the signature, not an addendum`,
              detail: { case: c.id, rows: late.map((r) => r.id) },
            });
          }
        }
        const staffAfter = await pg<{ id: string }>(stack, 'select id::text from case_staff where case_id = $1::uuid and created_at > $2 limit 5', [c.id, c.signed_at]);
        if (staffAfter.length) {
          v.push({ invariant: '9 anesthesia', what: `a signed case got ${staffAfter.length} staff row(s) made after the signature`, cause: '9 anesthesia | staff row after the signature', detail: { case: c.id } });
        }
      }
      // "Who is charting": a change of who charts is never silent. When the case is charted by
      // another account or device than the one that made it, the server wrote the event.
      const moved = (c.charting_user ?? null) !== (c.created_by ?? null) || (c.charting_device_id ?? null) !== (c.device_id ?? null);
      if (moved && (c.charting_user || c.charting_device_id)) {
        const recorded = await pg<{ n: number }>(stack,
          `select count(*)::int as n from case_events where case_id = $1::uuid and kind in ('charting_taken_over', 'charting_handover')`, [c.id]);
        if ((recorded[0]?.n ?? 0) === 0) {
          v.push({
            invariant: '9 anesthesia',
            what: 'a case is charted by another account or device than the one that started it, and no event records the change',
            cause: '9 anesthesia | charting changed without an event',
            detail: { case: c.id, status: c.status },
          });
        }
      }
    }
  }

  return v;
}

/** For the report: phones on which nobody is signed in, and what their files still hold. */
export async function leftOnDisk(driver: PhoneDriver): Promise<{ charts: number; rows: number } | null> {
  const disk = await driver.peekDisk().catch(() => null);
  if (!disk?.tables) return null;
  const charts = (disk.tables.patients ?? []).length;
  const rows = Object.values(disk.tables).reduce((sum, list) => sum + list.length, 0);
  return { charts, rows };
}
