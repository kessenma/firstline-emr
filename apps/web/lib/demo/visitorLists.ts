// apps/web/lib/demo/visitorLists.ts
//
// Lists of people on a demo server leave out other visitors' own accounts
// (docs/features/demo-per-visitor.md): each visitor sees the seeded clinic and their own
// accounts (the admin and the doctor copy one browser or phone entered as), never the copies
// other visitors are using. On a server that isn't a demo users.demo_visitor_id is null on every
// row, so these conditions leave nothing out.

import { sql, type AnyColumn, type SQL } from "drizzle-orm";
import { users } from "@/db/schema/users";

/**
 * Ids of visitors' copies that belong to someone other than `viewerId`: every copy, except the
 * viewer's own and those made for the same visitor id (the viewer's other role).
 */
function otherVisitorsCopies(viewerId: string | null | undefined): SQL {
  if (!viewerId) return sql`select id from users where demo_visitor_id is not null`;
  return sql`select u.id from users u join demo_visitors v on v.id = u.demo_visitor_id
    where u.id <> ${viewerId}
      and (v.key_hash is null or v.key_hash is distinct from (
        select v2.key_hash from users u2 join demo_visitors v2 on v2.id = u2.demo_visitor_id
         where u2.id = ${viewerId}))`;
}

/** For a query over `users`: every account except other visitors' copies. */
export function notAnotherVisitor(viewerId: string | null | undefined): SQL {
  return sql`(${users.demoVisitorId} is null or ${users.id} not in (${otherVisitorsCopies(viewerId)}))`;
}

/** For a query over a table with a user id column: rows of other visitors' copies left out. */
export function notAnotherVisitorsRow(
  userIdColumn: AnyColumn,
  viewerId: string | null | undefined,
): SQL {
  return sql`${userIdColumn} not in (${otherVisitorsCopies(viewerId)})`;
}
