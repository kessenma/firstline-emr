// lib/anesthesia/ordersOfMission.ts
// The mission filter of the admin's medication orders (docs/features/anesthesia/
// drugs-on-a-mission, D4; phase DR6).
//
// `med_orders` has no mission of its own; the patient has one. The filter is one more condition
// on a list the caller already gets: it is joined to the route's own conditions with AND, so it
// can only take orders away. It decides nothing about who is answered (the route's own check
// does, before this is asked) and it reads no order.
//
//   nothing asked      no condition: the list as it always was.
//   a mission's id     the orders whose patient is on that mission. An id of a mission that
//                      does not exist matches no patient: no order. Which demo space's orders
//                      a session lists stays the route's own condition (an order takes its
//                      space from its patient), so an id never reaches another space.
//   any other text     no order.
import { eq, inArray, sql, type SQL } from "drizzle-orm";
import { isUuid } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { medOrders, patients } from "@/db/schema";
import { ORDERS_MISSION_QUERY } from "./ordersOfMissionShape";

/** The condition for the mission a request names, or undefined when it names none. */
export function ordersOfMission(searchParams: URLSearchParams): SQL | undefined {
  const asked = searchParams.get(ORDERS_MISSION_QUERY);
  if (asked === null || asked === "") return undefined;
  if (!isUuid(asked)) return sql`false`;
  return inArray(medOrders.patientId, db.select({ id: patients.id }).from(patients).where(eq(patients.missionId, asked.toLowerCase())));
}
