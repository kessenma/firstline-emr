// apps/web/lib/demo/portalSpaces.ts
//
// The patient portal's rows in demo visitors' spaces (docs/features/patient-portal/phases/
// 10-demo.md; spaces: lib/demo/spaces.ts, docs/features/demo-per-visitor.md step B).
//
// Every portal table is keyed by its patient (or by a message of the patient's thread), and a
// visitor's accounts open only the patients of their own space (the chart rule), so portal rows
// need no `demo_space` of their own: a visitor's portal session is made for a patient of their
// space and reads that patient's rows only. None of them is in SPACE_TABLES.
//
// Two things still follow the space, and this file does them:
//   copy    a new space gets the template's message routes (portal_message_meta of the seeded
//           portal patient's messages), pointed at its own copies of those messages, so a copy
//           shows "written in the portal" like the template.
//   reset   the rows of spaces still in use are set aside with the spaces and put back after
//           them: message routes, the patient's portal state (read marker, choice, doorbell) and
//           the chart change record. Sign-ins (portal_sessions, links, pairings) and notices are
//           not kept: a reset signs a demo portal out, and the visitor opens it again.
//
// Called inside the copy's and the reset's transactions (copyTemplateIntoSpace, setAsideSpaces,
// putBackSpaces); nothing here runs on a server that isn't a demo.

import { sql, type SQL } from "drizzle-orm";
import type { SeedTx } from "./seed";

type Tx = SeedTx;

const rowsOf = <T>(result: unknown): T[] => (result as { rows: T[] }).rows;
const countOf = (result: unknown) => (result as { rowCount?: number | null }).rowCount ?? 0;

/** Portal tables whose rows follow a space through a reset, and how a row finds its space. */
export const PORTAL_ROWS_KEPT = {
  portal_message_meta: "the message's space (telegram_messages.demo_space)",
  portal_patient_state: "the patient's space",
  chart_changes: "the patient's space",
} as const;

/** Portal tables a reset empties even for spaces in use. */
export const PORTAL_ROWS_NOT_KEPT = [
  "portal_sessions",
  "portal_signin_links",
  "portal_pairings",
  "portal_code_attempts",
  "portal_notices",
] as const;

/**
 * After copyTemplateIntoSpace: the template's message routes for the space's copies of those
 * messages. Answers how many were written.
 */
export async function copyPortalRowsIntoSpace(tx: Tx, space: string): Promise<number> {
  const result = await tx.execute(sql`
    insert into portal_message_meta (message_id, via, created_at)
    select demo_copy_id(${space}::uuid, m.message_id), m.via, m.created_at
      from portal_message_meta m
      join telegram_messages src on src.id = m.message_id
     where src.demo_space is null
       and exists (select 1 from telegram_messages c
                    where c.id = demo_copy_id(${space}::uuid, m.message_id)
                      and c.demo_space = ${space}::uuid)
    on conflict do nothing`);
  return countOf(result);
}

/**
 * Before a reset's wipe (with setAsideSpaces): copy the kept portal rows of every space still in
 * use (`live`: liveSpacesSql) into temporary tables that go when the transaction ends.
 */
export async function setAsidePortalRows(tx: Tx, live: SQL): Promise<number> {
  await tx.execute(sql`drop table if exists demo_keep_portal_message_meta`);
  await tx.execute(sql`
    create temp table demo_keep_portal_message_meta on commit drop as
    select m.* from portal_message_meta m
      join telegram_messages t on t.id = m.message_id
     where t.demo_space in (${live})`);
  for (const table of ["portal_patient_state", "chart_changes"] as const) {
    const keep = sql.identifier(`demo_keep_${table}`);
    await tx.execute(sql`drop table if exists ${keep}`);
    await tx.execute(sql`
      create temp table ${keep} on commit drop as
      select r.* from ${sql.identifier(table)} r
        join patients p on p.id = r.patient_id
       where p.demo_space in (${live})`);
  }
  const [row] = rowsOf<{ n: number }>(
    await tx.execute(sql`
      select (select count(*) from demo_keep_portal_message_meta)
           + (select count(*) from demo_keep_portal_patient_state)
           + (select count(*) from demo_keep_chart_changes) as n`),
  );
  return Number(row?.n ?? 0);
}

/**
 * After putBackSpaces: put the set-aside portal rows back, for the messages and patients that
 * came back. A change record whose account went with the reset keeps its name, not the link
 * (as when an account is deleted). Answers how many rows were put back.
 */
export async function putBackPortalRows(tx: Tx): Promise<number> {
  let rows = 0;
  rows += countOf(
    await tx.execute(sql`
      insert into portal_message_meta
      select k.* from demo_keep_portal_message_meta k
       where exists (select 1 from telegram_messages t where t.id = k.message_id)
      on conflict do nothing`),
  );
  rows += countOf(
    await tx.execute(sql`
      insert into portal_patient_state
      select k.* from demo_keep_portal_patient_state k
       where exists (select 1 from patients p where p.id = k.patient_id)
      on conflict do nothing`),
  );
  await tx.execute(sql`
    update demo_keep_chart_changes k set actor_user_id = null
     where k.actor_user_id is not null
       and not exists (select 1 from users u where u.id = k.actor_user_id)`);
  rows += countOf(
    await tx.execute(sql`
      insert into chart_changes
      select k.* from demo_keep_chart_changes k
       where exists (select 1 from patients p where p.id = k.patient_id)
      on conflict do nothing`),
  );
  return rows;
}
