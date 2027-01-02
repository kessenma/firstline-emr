// apps/web/lib/demo/spaces.ts
//
// A demo visitor's own copy of the made-up patients (docs/features/demo-per-visitor.md, step B).
//
//   space       one per visitor id: a random uuid in users.demo_space of the visitor's own
//               accounts (the admin and the doctor copy share it) and in `demo_space` of every
//               row the copy holds (SPACE_TABLES). Triggers fill it on the chart rows
//               (db/migrations/demo_spaces.sql).
//   template    the seeded patients (no space, created before the last reset) and their chart
//               rows. A copy takes them all, with new ids worked out from the space and the
//               original id (demo_copy_id), so the copy of a row is found again after a reset.
//   accounts    references to the role's seeded account (amira, sara) point at the visitor's own
//               copy; references to the rest of the seeded clinic (other doctors, triage) stay.
//               An account made later for the same visitor takes over its template's places
//               (adoptAccountInSpace).
//   reset       the rows of spaces still in use are set aside before the wipe and put back
//               after the seed (setAsideSpaces, putBackSpaces); every other space goes with it.
//
// Nothing here runs on a server that isn't a demo: every caller checks isDemo() first, and on
// such a server every space is NULL.

import { createHash, randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import type { SeedTx } from "./seed";
import { visitorIdleCutoff } from "./visitorRules";

type Tx = SeedTx;

const rowsOf = <T>(result: unknown): T[] => (result as { rows: T[] }).rows;

/**
 * Tables whose rows belong to a space through their patient (or their Telegram thread): every
 * table a visitor's copy of a chart writes. Each has `demo_space`, filled by a trigger.
 * users, admins and user_settings carry it too (the visitor's own accounts) but are kept by the
 * reset through visitorAwareDeletes (lib/demo/visitors.ts), not here.
 */
export const SPACE_TABLES = [
  "patients",
  // What a patient holds of the specialty catalogue (the cutover: the rows are the only place
  // it is written, so a copy of a patient takes them like its other chart rows). Its id and
  // its space are filled by the table's own trigger (db/migrations/specialties.sql).
  "patient_specialties",
  "notes",
  "note_edits",
  "video_call_sessions",
  "med_orders",
  "rx_orders",
  "rx_order_items",
  "patient_media",
  "patient_list_items",
  "patient_encounters",
  "patient_observations",
  "surgical_cases",
  "case_staff",
  "case_events",
  "case_doses",
  "case_fluids",
  "case_readings",
  "case_checklist",
  "case_controlled_drugs",
  "anesthesia_assessments",
  "patient_care_team",
  "care_team_conflicts",
  "telegram_threads",
  "telegram_thread_participants",
  "telegram_messages",
  "patient_follow_ups",
  // My cases (docs/features/my-cases/contract.md, Demo spaces): the plan's people and calls
  // belong to their patient; the five mission-keyed tables to no patient (MISSION_KEYED).
  "case_assignments",
  "case_calls",
  "mission_case_settings",
  "mission_roles",
  "mission_local_staff",
  "case_list_drafts",
  "case_list_publications",
  // My cases round 2 (contract: Round 2, Backup, delete, demo): room teams are mission-keyed;
  // membership rows take their member's space by trigger, so only the rows of the role
  // accounts a visitor copies land in the space (the others meet the seeded row and are
  // skipped by `on conflict do nothing`).
  "case_room_teams",
  "team_members",
  // Anesthesia round 2 (docs/features/anesthesia/round-2/contract.md, Demo): drips, handoffs
  // and requests belong to their patient; a request's history to its request (BY_PARENT); the
  // settings and the drugs sheet, with its history, to no patient (MISSION_KEYED).
  // anesthesia_list_changes is not here: the two lists cannot be saved on a demo.
  "case_infusion_steps",
  "case_handoffs",
  "anesthesia_requests",
  "anesthesia_request_events",
  "mission_anesthesia_settings",
  "mission_drug_sheet_rows",
  "mission_drug_sheet_changes",
  // MedGemma's record of suggestions (docs/features/medgemma, D8): belongs to its patient.
  "medgemma_suggestions",
] as const;

export type SpaceTable = (typeof SPACE_TABLES)[number];

/**
 * Space tables that belong to no patient (My cases, and anesthesia round 2's settings and drugs
 * sheet): a copy takes the seeded clinic's rows (demo_space null), and the routes fill
 * demo_space from the caller's session.
 */
const MISSION_KEYED: ReadonlySet<SpaceTable> = new Set([
  "mission_case_settings",
  "mission_roles",
  "mission_local_staff",
  "case_list_drafts",
  "case_list_publications",
  "case_room_teams",
  "team_members",
  "mission_anesthesia_settings",
  "mission_drug_sheet_rows",
  "mission_drug_sheet_changes",
]);

/**
 * Tables that belong to a patient through a parent row of another table: the column naming the
 * parent, and the parent's table (which has `patient_id`).
 */
const BY_PARENT: Partial<Record<SpaceTable, { column: string; parent: SpaceTable }>> = {
  anesthesia_request_events: { column: "request_id", parent: "anesthesia_requests" },
};

/** Tables that belong to a patient through a Telegram thread, and the column naming it. */
const BY_THREAD: Partial<Record<SpaceTable, string>> = {
  telegram_thread_participants: "thread_id",
  telegram_messages: "thread_id",
  patient_follow_ups: "telegram_thread_id",
};

/** Columns holding a Telegram chat id: a copy gets its own (they are unique per thread). */
const CHAT_ID_COLUMNS: Partial<Record<SpaceTable, string[]>> = {
  patients: ["telegram_chat_id"],
  telegram_threads: ["chat_id"],
  patient_follow_ups: ["chat_id"],
  telegram_messages: ["chat_id"],
};

/**
 * The id of a row's copy in a space, as demo_copy_id() in the database works it out: md5 of
 * "<space>:<id>" in the version-5 layout.
 */
export function demoCopyId(space: string, id: string): string {
  const hex = createHash("md5").update(`${space}:${id}`).digest("hex").split("");
  hex[12] = "5";
  hex[16] = "8";
  const h = hex.join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function newSpaceId(): string {
  return randomUUID();
}

/** The template: seeded patients (no space, made before the last reset). */
const TEMPLATE_PATIENTS = sql.raw(`
  select p.id from patients p
   where p.demo_space is null
     and p.created_at <= coalesce((select last_reset_at from demo_state where id = 1), now())`);

/** SQL for the template rows of one table (alias `src`). */
function templateFilter(table: SpaceTable): SQL {
  if (table === "patients") return sql`src.id in (${TEMPLATE_PATIENTS})`;
  if (MISSION_KEYED.has(table)) return sql`src.demo_space is null`;
  const threadColumn = BY_THREAD[table];
  if (threadColumn) {
    return sql`src.${sql.identifier(threadColumn)} in (
      select t.id from telegram_threads t where t.patient_id in (${TEMPLATE_PATIENTS}))`;
  }
  const byParent = BY_PARENT[table];
  if (byParent) {
    return sql`src.${sql.identifier(byParent.column)} in (
      select parent.id from ${sql.identifier(byParent.parent)} parent
       where parent.patient_id in (${TEMPLATE_PATIENTS}))`;
  }
  return sql`src.patient_id in (${TEMPLATE_PATIENTS})`;
}

interface ColumnInfo {
  table: string;
  column: string;
  dataType: string;
  udt: string;
  generated: boolean;
}

interface ForeignKeyInfo {
  table: string;
  column: string;
  parent: string;
  parentColumn: string;
  notNull: boolean;
}

async function columnsOf(tx: Tx): Promise<Map<string, ColumnInfo[]>> {
  const rows = rowsOf<{
    table_name: string;
    column_name: string;
    data_type: string;
    udt_name: string;
    is_generated: string;
    generation_expression: string | null;
  }>(
    await tx.execute(sql`
      select table_name, column_name, data_type, udt_name, is_generated, generation_expression
        from information_schema.columns
       where table_schema = current_schema()
         and table_name in (${sql.join(
           SPACE_TABLES.map((t) => sql`${t}`),
           sql`, `,
         )})
       order by table_name, ordinal_position`),
  );
  const out = new Map<string, ColumnInfo[]>();
  for (const r of rows) {
    const list = out.get(r.table_name) ?? [];
    list.push({
      table: r.table_name,
      column: r.column_name,
      dataType: r.data_type,
      udt: r.udt_name,
      generated: r.is_generated === "ALWAYS" || !!r.generation_expression,
    });
    out.set(r.table_name, list);
  }
  return out;
}

async function foreignKeysOf(tx: Tx): Promise<ForeignKeyInfo[]> {
  return rowsOf<{
    child: string;
    col: string;
    parent: string;
    pcol: string;
    notnull: boolean;
  }>(
    await tx.execute(sql`
      select child.relname as child, a.attname as col, parent.relname as parent,
             pa.attname as pcol, a.attnotnull as notnull
        from pg_constraint c
        join pg_class child on child.oid = c.conrelid
        join pg_class parent on parent.oid = c.confrelid
        join pg_namespace n on n.oid = child.relnamespace
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
        join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
       where c.contype = 'f' and n.nspname = current_schema()
         and array_length(c.conkey, 1) = 1`),
  ).map((r) => ({
    table: r.child,
    column: r.col,
    parent: r.parent,
    parentColumn: r.pcol,
    notNull: r.notnull,
  }));
}

/**
 * Run `work` with the chart rule's triggers held for the rest of the transaction
 * (firstline.chart_access_deferred, db/migrations/chart_sync_scope.sql), then bring sync_scope and
 * patient_access in line once: for `users` only, or for everyone when `users` is null. A copy
 * writes some hundred rows and a reset thousands; one pass is far cheaper than a trigger per row.
 */
export async function withChartAccessDeferred<T>(
  tx: Tx,
  users: readonly string[] | null,
  work: () => Promise<T>,
): Promise<T> {
  const [before] = rowsOf<{ v: string | null }>(
    await tx.execute(sql`select current_setting('firstline.chart_access_deferred', true) as v`),
  );
  const wasOn = before?.v === "on";
  await tx.execute(sql`select set_config('firstline.chart_access_deferred', 'on', true)`);
  const result = await work();
  if (wasOn) return result; // an outer caller refreshes at its end
  await tx.execute(sql`select set_config('firstline.chart_access_deferred', 'off', true)`);
  if (users === null) {
    await tx.execute(sql`select chart_access_refresh(null, null)`);
  } else {
    for (const id of users) await tx.execute(sql`select chart_access_refresh(${id}::uuid, null)`);
  }
  return result;
}

/** The accounts of a space (the visitor's admin and doctor copies). */
async function accountsOfSpace(tx: Tx, space: string): Promise<string[]> {
  return rowsOf<{ id: string }>(
    await tx.execute(sql`select id from users where demo_space = ${space}::uuid`),
  ).map((r) => r.id);
}

/** SPACE_TABLES with every table after the tables it points at. */
export function parentsFirst(edges: ReadonlyArray<{ table: string; parent: string }>): SpaceTable[] {
  const wanted = new Set<string>(SPACE_TABLES);
  const order: SpaceTable[] = [];
  const placed = new Set<string>();
  const parentsOf = (t: string) =>
    edges.filter((e) => e.table === t && e.parent !== t && wanted.has(e.parent)).map((e) => e.parent);
  while (order.length < SPACE_TABLES.length) {
    const next = SPACE_TABLES.find(
      (t) => !placed.has(t) && parentsOf(t).every((p) => placed.has(p)),
    );
    if (!next) throw new Error("Demo spaces: tables point at each other");
    order.push(next);
    placed.add(next);
  }
  return order;
}

/** An account in a copy: the seeded account (template) and the visitor's own copy of it. */
export interface AccountSwap {
  templateId: string;
  copyId: string;
}

const lit = (value: string) => sql.raw(`'${value.replace(/'/g, "''")}'`);

/** CASE that swaps template account ids for copies, on an expression of type `cast`. */
function swapAccounts(expr: SQL, swaps: readonly AccountSwap[], cast: string): SQL | null {
  if (swaps.length === 0) return null;
  return sql`case ${expr} ${sql.join(
    swaps.map((s) => sql`when ${lit(s.templateId)}::${sql.raw(cast)} then ${lit(s.copyId)}::${sql.raw(cast)}`),
    sql` `,
  )} else ${expr} end`;
}

/** The value a copied row gets for one column. */
function copiedValue(
  table: SpaceTable,
  col: ColumnInfo,
  space: string,
  swaps: readonly AccountSwap[],
): SQL {
  const c = sql`src.${sql.identifier(col.column)}`;
  const spaceLit = sql`${lit(space)}::uuid`;
  if (col.column === "id") return sql`demo_copy_id(${spaceLit}, src.id)`;
  if (col.column === "demo_space") return spaceLit;
  if (table === "patients" && col.column === "mrn") return sql`nextval('patients_mrn_seq')`;
  if (table === "video_call_sessions" && col.column === "invite_token") {
    return sql`md5(random()::text || clock_timestamp()::text || src.id::text)`;
  }
  if (CHAT_ID_COLUMNS[table]?.includes(col.column)) {
    return sql`case when ${c} is null or ${c} = '' then ${c}
      else 'demo-' || substr(md5(${spaceLit}::text || ':' || ${c}), 1, 16) end`;
  }
  if (col.udt === "uuid") {
    // A template row's id (its own table's or another's) becomes its copy's id; the role's
    // seeded account becomes the visitor's own; anything else (the rest of the seeded clinic,
    // the mission) stays.
    const swapped = swapAccounts(c, swaps, "uuid") ?? c;
    return sql`case when ${c} is null then null
      when exists (select 1 from demo_copy_source s where s.id = ${c}) then demo_copy_id(${spaceLit}, ${c})
      else ${swapped} end`;
  }
  if (col.udt === "_text") {
    if (swaps.length === 0) return c;
    return sql`case when ${c} is null then null else array(select ${swapAccounts(sql`x`, swaps, "text")} from unnest(${c}) as x) end`;
  }
  if ((col.udt === "varchar" || col.udt === "text") && col.column.endsWith("_id")) {
    return swapAccounts(c, swaps, "text") ?? c;
  }
  if (col.udt === "json" || col.udt === "jsonb") {
    let expr: SQL = sql`${c}::text`;
    for (const s of swaps) expr = sql`replace(${expr}, ${lit(s.templateId)}, ${lit(s.copyId)})`;
    const swapped = swaps.length === 0 ? c : sql`(${expr})::${sql.raw(col.udt)}`;
    // A draft names cases, assignments and patients by id: point them at the space's copies
    // (db/migrations/my_cases.sql).
    if (table === "case_list_drafts" && col.column === "data") {
      return sql`my_cases_copy_draft(${spaceLit}, ${swapped})`;
    }
    return swapped;
  }
  return c;
}

/**
 * Copy the template into `space`: every seeded patient and every row of their charts, with the
 * role accounts in `swaps` replaced by the visitor's own. Runs inside the caller's transaction
 * (the visitor lock). Answers how many patients the space holds.
 */
export async function copyTemplateIntoSpace(
  tx: Tx,
  space: string,
  swaps: readonly AccountSwap[],
): Promise<number> {
  // The chart rule's tables: only the space's own accounts can hold its charts.
  const accounts = [...new Set([...swaps.map((s) => s.copyId), ...(await accountsOfSpace(tx, space))])];
  return withChartAccessDeferred(tx, accounts, () => copyRows(tx, space, swaps));
}

async function copyRows(tx: Tx, space: string, swaps: readonly AccountSwap[]): Promise<number> {
  const columns = await columnsOf(tx);
  const edges = await foreignKeysOf(tx);
  const order = parentsFirst(edges);

  // Every template row's id, so references between them become references between the copies.
  await tx.execute(sql`create temp table if not exists demo_copy_source (id uuid primary key) on commit drop`);
  await tx.execute(sql`delete from demo_copy_source where true`);
  for (const table of order) {
    await tx.execute(sql`
      insert into demo_copy_source (id)
      select src.id from ${sql.identifier(table)} src where ${templateFilter(table)}
      on conflict do nothing`);
  }

  for (const table of order) {
    const cols = (columns.get(table) ?? []).filter((c) => !c.generated);
    const names = sql.join(cols.map((c) => sql.identifier(c.column)), sql`, `);
    const values = sql.join(cols.map((c) => copiedValue(table, c, space, swaps)), sql`, `);
    await tx.execute(sql`
      insert into ${sql.identifier(table)} (${names})
      select ${values} from ${sql.identifier(table)} src where ${templateFilter(table)}
      on conflict do nothing`);
  }
  await rebuildCareTeams(tx, space);

  const [row] = rowsOf<{ n: number }>(
    await tx.execute(sql`select count(*)::int as n from patients where demo_space = ${space}::uuid`),
  );
  return row?.n ?? 0;
}

/**
 * A visitor's second account (the other role) joins a space made by their first: it takes over
 * the places its seeded account has in the copy (care teams, cases, authorship, read state).
 */
export async function adoptAccountInSpace(tx: Tx, space: string, swap: AccountSwap): Promise<void> {
  const accounts = [...new Set([swap.copyId, swap.templateId, ...(await accountsOfSpace(tx, space))])];
  await withChartAccessDeferred(tx, accounts, () => adoptRows(tx, space, swap));
}

async function adoptRows(tx: Tx, space: string, swap: AccountSwap): Promise<void> {
  const columns = await columnsOf(tx);
  const from = swap.templateId;
  const to = swap.copyId;
  for (const table of SPACE_TABLES) {
    for (const col of columns.get(table) ?? []) {
      if (col.generated || col.column === "id" || col.column === "demo_space") continue;
      const c = sql.identifier(col.column);
      const t = sql.identifier(table);
      if (col.udt === "uuid") {
        await tx.execute(sql`update ${t} set ${c} = ${to}::uuid
          where demo_space = ${space}::uuid and ${c} = ${from}::uuid`);
      } else if (col.udt === "_text") {
        await tx.execute(sql`update ${t} set ${c} = array_replace(${c}, ${from}::text, ${to}::text)
          where demo_space = ${space}::uuid and ${from}::text = any(${c})`);
      } else if ((col.udt === "varchar" || col.udt === "text") && col.column.endsWith("_id")) {
        await tx.execute(sql`update ${t} set ${c} = ${to}
          where demo_space = ${space}::uuid and ${c} = ${from}`);
      } else if (col.udt === "json" || col.udt === "jsonb") {
        await tx.execute(sql`update ${t}
          set ${c} = replace(${c}::text, ${from}::text, ${to}::text)::${sql.raw(col.udt)}
          where demo_space = ${space}::uuid and strpos(${c}::text, ${from}::text) > 0`);
      }
    }
  }
  // Membership rows of the seeded account were left out of the copy (they stay in no space),
  // so each account made from it gets its own copies of them (team_members, round 2). Their ids
  // are worked out from the account, not the space: a visitor's Triage and Admin accounts are
  // both made from the same seeded account, in the same space.
  await tx.execute(sql`
    insert into team_members (id, kind, mission_id, user_id, joined_at, how)
    select demo_copy_id(${to}::uuid, t.id), t.kind, t.mission_id, ${to}::uuid, t.joined_at, t.how
      from team_members t
     where t.user_id = ${from}::uuid and t.demo_space is null and t.left_at is null
    on conflict do nothing`);
  await rebuildCareTeams(tx, space);
}

/**
 * The patient rows' copy of their care team (what the chart screens read), rebuilt from
 * patient_care_team as lib/server/syncCareTeamToPatient.ts does, for every patient of a space.
 */
export async function rebuildCareTeams(tx: Tx, space: string): Promise<void> {
  await tx.execute(sql`
    update patients p
       set care_team = coalesce((
         select json_agg(json_build_object(
                  'userId', ct.user_id,
                  'firstName', coalesce(u.first_name, ''),
                  'lastName', coalesce(u.last_name, ''),
                  'email', coalesce(u.email, ''),
                  'role', ct.role,
                  'isLead', ct.is_lead)
                order by ct.assigned_at, ct.id)
           from patient_care_team ct
           join users u on u.id = ct.user_id
          where ct.patient_id = p.id and ct.removed_at is null), '[]'::json)
     where p.demo_space = ${space}::uuid`);
}

/** SQL for the spaces still in use: a copy of the visitor that wasn't left, used within a day. */
export function liveSpacesSql(now: Date): SQL {
  return sql`
    select distinct u.demo_space from users u
      join demo_visitors v on v.id = u.demo_visitor_id
     where u.demo_space is not null
       and v.left_at is null
       and v.last_seen_at > ${visitorIdleCutoff(now)}`;
}

const keepTable = (table: SpaceTable) => sql.identifier(`demo_keep_${table}`);

/**
 * Before a reset's wipe: copy the rows of every space still in use into temporary tables (they
 * go when the transaction ends). Answers how many spaces were kept.
 */
export async function setAsideSpaces(tx: Tx, now: Date): Promise<number> {
  const [row] = rowsOf<{ n: number }>(
    await tx.execute(sql`select count(*)::int as n from (${liveSpacesSql(now)}) s`),
  );
  for (const table of SPACE_TABLES) {
    await tx.execute(sql`drop table if exists ${keepTable(table)}`);
    await tx.execute(sql`
      create temp table ${keepTable(table)} on commit drop as
      select * from ${sql.identifier(table)}
       where demo_space in (${liveSpacesSql(now)})`);
  }
  return row?.n ?? 0;
}

/**
 * After a reset's seed: put the set-aside rows back, parents first. A reference to a row the
 * reset removed for good (something another visitor made, a deleted account) is cleared where
 * the column allows it; a row that can't be without it stays out, with whatever depends on it.
 */
export async function putBackSpaces(tx: Tx): Promise<number> {
  const columns = await columnsOf(tx);
  const edges = await foreignKeysOf(tx);
  let rows = 0;
  for (const table of parentsFirst(edges)) {
    const keep = keepTable(table);
    for (const fk of edges.filter((e) => e.table === table)) {
      const missing = sql`k.${sql.identifier(fk.column)} is not null and not exists (
        select 1 from ${sql.identifier(fk.parent)} p
         where p.${sql.identifier(fk.parentColumn)} = k.${sql.identifier(fk.column)})`;
      if (fk.notNull) {
        await tx.execute(sql`delete from ${keep} k where ${missing}`);
      } else {
        await tx.execute(sql`update ${keep} k set ${sql.identifier(fk.column)} = null where ${missing}`);
      }
    }
    const cols = (columns.get(table) ?? []).filter((c) => !c.generated);
    const names = sql.join(cols.map((c) => sql.identifier(c.column)), sql`, `);
    const result = await tx.execute(sql`
      insert into ${sql.identifier(table)} (${names})
      select ${names} from ${keep}
      on conflict do nothing`);
    rows += (result as { rowCount?: number }).rowCount ?? 0;
  }
  return rows;
}
