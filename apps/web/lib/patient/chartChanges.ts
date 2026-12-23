// lib/patient/chartChanges.ts
// The chart change record (patient portal D13, db/schema/chartChanges.ts): one row per real
// change to a patient's details or to one of their list items, written by the shared write
// helpers (lib/clinical/listItems.ts, lib/patient/patientDetails.ts) inside their transaction,
// for staff on the web or the phone, the patient, and imports alike. Read by the chart's History
// (GET /api/patient/{id}/chart-changes).
//
// Every function takes a database handle (the app's `db` or a transaction); nothing here opens
// a connection of its own. Rows hold only the fields that changed, with the value before and
// after; a write that changes nothing leaves no row.

import { and, desc, eq } from "drizzle-orm";
import { chartChanges, users } from "@/db/schema";
import type {
  ChartChangeAction,
  ChartChangeActor,
  ChartChangeRow,
  ChartChangeTarget,
  ChartChangeVia,
  ChartFieldChange,
} from "@firstline/shared/patient-portal";
import type { DbOrTx } from "@/lib/clinical/listItems";

// ---------------------------------------------------------------------------------------------
// Who made a change
// ---------------------------------------------------------------------------------------------

/** Who made a change and through what. */
export interface ChartActor {
  actor: ChartChangeActor;
  via: ChartChangeVia;
  /** The staff account; null for the patient, the system and imports. */
  userId: string | null;
  /** Name as it is now (kept when the account goes). Left out: looked up from `users`. */
  name?: string | null;
}

/** The session fields a staff actor needs (UserSession from lib/dal.ts fits). */
interface StaffSessionLike {
  userId: string;
  firstName?: string | null;
  lastName?: string | null;
}

const SESSION_COOKIES = ["next-auth.session-token", "__Secure-next-auth.session-token"];

/**
 * Web or phone, by how the request signed in. `verifySessionFromRequest` reads the NextAuth
 * cookie first and a Bearer token only without one, so the same order decides here: a request
 * with the web session cookie is the web app (some web screens also send a Bearer header), a
 * Bearer token alone is the phone app (its PowerSync uploads use the same routes).
 */
export function staffVia(request: Request): "web" | "phone" {
  const cookie = request.headers.get("cookie") ?? "";
  const names = cookie.split(";").map((part) => part.trim().split("=")[0] ?? "");
  // NextAuth splits a long session into `<name>.0`, `<name>.1`, ...
  if (names.some((n) => SESSION_COOKIES.some((s) => n === s || n.startsWith(`${s}.`)))) return "web";
  const auth = request.headers.get("authorization") ?? "";
  return /^bearer\s+/i.test(auth) ? "phone" : "web";
}

/** A staff member through the web app or the phone app (by the request's sign-in). */
export function staffActor(session: StaffSessionLike, request: Request): ChartActor {
  const name = [session.firstName, session.lastName].filter(Boolean).join(" ").trim();
  return {
    actor: "staff",
    via: staffVia(request),
    userId: session.userId,
    ...(name ? { name } : {}),
  };
}

/** Rows an import brings in (the OpenEMR pull and FHIR uploads). */
export const IMPORT_ACTOR: ChartActor = Object.freeze({
  actor: "system",
  via: "import",
  userId: null,
  name: null,
});

/**
 * The patient: through the portal, or through the web intake form they fill in from Telegram
 * (via `web`, the only web page a patient writes their chart from today).
 */
export function patientActor(via: "portal" | "web"): ChartActor {
  return { actor: "patient", via, userId: null, name: null };
}

/** Fills in a staff actor's name from `users` when the caller didn't give one. */
export async function resolveChartActor(handle: DbOrTx, actor: ChartActor): Promise<ChartActor> {
  if (actor.name !== undefined || !actor.userId) return { ...actor, name: actor.name ?? null };
  const [u] = await handle
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(eq(users.id, actor.userId))
    .limit(1);
  const name = u ? [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.email : null;
  return { ...actor, name: name ?? null };
}

// ---------------------------------------------------------------------------------------------
// What changed
// ---------------------------------------------------------------------------------------------

/**
 * A value as the record keeps it: dates as ISO text, missing and empty text as null, objects
 * (a phone number, a JSON list) as they are.
 */
export function recordedValue(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === "string" && value === "") return null;
  return value;
}

/** JSON with object keys sorted, so `{a, b}` and `{b, a}` compare equal. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** True when the record would show no difference between the two values. */
export function sameRecordedValue(a: unknown, b: unknown): boolean {
  return stableJson(recordedValue(a)) === stableJson(recordedValue(b));
}

/**
 * The fields of `fields` whose value differs between `before` and `after`, in the order given,
 * each with both values as the record keeps them. A field missing from one side counts as null.
 * `normalize` maps a field's raw value first (e.g. a date of birth to its calendar day, so a
 * time-of-day difference of the same day is no change).
 */
export function diffFields<T extends object>(
  before: Partial<T> | null | undefined,
  after: Partial<T> | null | undefined,
  fields: readonly (keyof T & string)[],
  normalize: Partial<Record<keyof T & string, (value: unknown) => unknown>> = {},
): ChartFieldChange[] {
  const out: ChartFieldChange[] = [];
  for (const field of fields) {
    const map = normalize[field] ?? ((v: unknown) => v);
    const was = map(before ? (before as Record<string, unknown>)[field] : undefined);
    const now = map(after ? (after as Record<string, unknown>)[field] : undefined);
    if (!sameRecordedValue(was, now)) {
      out.push({ field, before: recordedValue(was), after: recordedValue(now) });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------------------------

export interface ChartChangeInput {
  patientId: string;
  actor: ChartActor;
  target: ChartChangeTarget;
  /** The list item for target `list_item`; null for the patient's own details. */
  targetId?: string | null;
  itemKind?: string | null;
  action: ChartChangeAction;
  changes: ChartFieldChange[];
}

let lastOccurredMs = 0;
/** Times that strictly increase within this process, so rows of one transaction keep their order. */
function nextOccurredAt(): Date {
  const now = Date.now();
  lastOccurredMs = now > lastOccurredMs ? now : lastOccurredMs + 1;
  return new Date(lastOccurredMs);
}

/**
 * Writes one change row in the caller's transaction. Returns false (and writes nothing) when
 * `changes` is empty: a request that changes nothing leaves no row. Pass an actor already
 * resolved with `resolveChartActor` when writing several rows, to look the name up once.
 */
export async function recordChartChange(handle: DbOrTx, change: ChartChangeInput): Promise<boolean> {
  if (change.changes.length === 0) return false;
  const actor = await resolveChartActor(handle, change.actor);
  await handle.insert(chartChanges).values({
    patientId: change.patientId,
    occurredAt: nextOccurredAt(),
    actor: actor.actor,
    actorUserId: actor.userId,
    actorName: actor.name ?? null,
    via: actor.via,
    target: change.target,
    targetId: change.targetId ?? null,
    itemKind: change.itemKind ?? null,
    action: change.action,
    changes: change.changes,
  });
  return true;
}

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

/** A change row as the chart's History reads it, with the staff member's account type now. */
export type ChartChangeView = ChartChangeRow & { actorRole: string | null };

export interface ChartChangesQuery {
  /** A list item's id, or "patient" for the details block; every change when left out. */
  target?: string;
  /** Newest rows first, at most this many (default 500). */
  limit?: number;
}

/** A patient's chart changes, newest first. */
export async function listChartChanges(
  handle: DbOrTx,
  patientId: string,
  query: ChartChangesQuery = {},
): Promise<ChartChangeView[]> {
  const where = [eq(chartChanges.patientId, patientId)];
  if (query.target === "patient") where.push(eq(chartChanges.target, "patient"));
  else if (query.target) where.push(eq(chartChanges.targetId, query.target));
  const rows = await handle
    .select({
      id: chartChanges.id,
      occurredAt: chartChanges.occurredAt,
      actor: chartChanges.actor,
      actorName: chartChanges.actorName,
      actorRole: users.accountType,
      via: chartChanges.via,
      target: chartChanges.target,
      targetId: chartChanges.targetId,
      itemKind: chartChanges.itemKind,
      action: chartChanges.action,
      changes: chartChanges.changes,
    })
    .from(chartChanges)
    .leftJoin(users, eq(users.id, chartChanges.actorUserId))
    .where(and(...where))
    .orderBy(desc(chartChanges.occurredAt), desc(chartChanges.id))
    .limit(Math.max(1, Math.min(query.limit ?? 500, 2000)));
  return rows.map((r) => ({
    ...r,
    occurredAt: r.occurredAt instanceof Date ? r.occurredAt.toISOString() : String(r.occurredAt),
    actorRole: r.actorRole ?? null,
    changes: Array.isArray(r.changes) ? r.changes : [],
  }));
}
