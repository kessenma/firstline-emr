// apps/web/lib/demo/visitorLists.ts
//
// Lists of people on a demo server leave out other visitors' own accounts
// (docs/features/demo-per-visitor.md): each visitor sees the seeded clinic and their own
// accounts (the admin and the doctor copy one browser or phone entered as), never the copies
// other visitors are using. The seeded account a viewer's own was copied from is left out too:
// the visitor is that person in the demo, so the name would show twice.
//
// On a server that isn't a demo users.demo_visitor_id and users.demo_space are null on every row
// and no viewer is a visitor, so these conditions leave nothing out.

import { sql, type AnyColumn, type SQL } from "drizzle-orm";
import { DEMO_TEMPLATE_EMAILS } from "@firstline/shared/demo";
import { users } from "@/db/schema/users";

/** demo_visitors rows of the viewer: their own copy and those made for the same visitor id. */
function viewersVisitorRows(viewerId: string): SQL {
  return sql`select v.id, v.role from demo_visitors v
    where v.id = (select demo_visitor_id from users where id = ${viewerId})
       or v.key_hash = (
         select v2.key_hash from users u2 join demo_visitors v2 on v2.id = u2.demo_visitor_id
          where u2.id = ${viewerId})`;
}

/**
 * Ids of visitors' copies that belong to someone other than `viewerId`: every copy, except the
 * viewer's own and those made for the same visitor id (the viewer's other role); and every other
 * account of a space that is not the viewer's (a telehealth visitor's clinicians, and the
 * templates they are copied from, which sit in a space of their own:
 * lib/demo/telehealthClinicians.ts). Accounts without a space (the seeded clinic) are never in it.
 */
function otherVisitorsCopies(viewerId: string | null | undefined): SQL {
  if (!viewerId) return sql`select id from users where demo_visitor_id is not null or demo_space is not null`;
  return sql`select u.id from users u
    where (u.demo_visitor_id is not null
           and u.demo_visitor_id not in (select id from (${viewersVisitorRows(viewerId)}) mine))
       or (u.demo_visitor_id is null and u.demo_space is not null
           and u.demo_space is distinct from (select v.demo_space from users v where v.id = ${viewerId}))`;
}

/** E-mails of the seeded accounts the viewer's own copies were made from ('' when none). */
function viewersTemplates(viewerId: string): SQL {
  // One branch per role word that has a seeded account (DEMO_TEMPLATE_EMAILS).
  const branches = Object.entries(DEMO_TEMPLATE_EMAILS).map(
    ([role, email]) => sql`when ${role} then ${email}`,
  );
  return sql`select case mine.role ${sql.join(branches, sql` `)} else '' end
    from (${viewersVisitorRows(viewerId)}) mine`;
}

/** For a query over `users`: every account except other visitors' copies and the viewer's template. */
export function notAnotherVisitor(viewerId: string | null | undefined): SQL {
  const notOthers = sql`((${users.demoVisitorId} is null and ${users.demoSpace} is null) or ${users.id} not in (${otherVisitorsCopies(viewerId)}))`;
  if (!viewerId) return notOthers;
  return sql`(${notOthers} and ${users.email} not in (${viewersTemplates(viewerId)}))`;
}

/** For a query over a table with a user id column: rows of other visitors' copies left out. */
export function notAnotherVisitorsRow(
  userIdColumn: AnyColumn,
  viewerId: string | null | undefined,
): SQL {
  return sql`${userIdColumn} not in (${otherVisitorsCopies(viewerId)})`;
}

/** The opposite of notAnotherVisitorsRow: rows whose user is another visitor's copy. */
export function anotherVisitorsRow(
  userIdColumn: AnyColumn,
  viewerId: string | null | undefined,
): SQL {
  return sql`${userIdColumn} in (${otherVisitorsCopies(viewerId)})`;
}
