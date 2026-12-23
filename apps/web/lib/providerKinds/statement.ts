// apps/web/lib/providerKinds/statement.ts
//
// A person's kind of care provider and stage of training on the server
// (docs/features/clinician-roles; the work order docs/features/specialties-and-demo-entry,
// phase K1): what an account holds, whether it may be given what a request sent, and the
// write. The rules are decideProviderKind in @firstline/shared/user; this file reads the
// catalogue and the account for it.
//
// A kind is a label. WHO may set one is decided by each route before it calls the check
// (lib/providerKinds/providerKinds.db.test.ts holds every route's answer), and nothing that
// opens a chart, decides what a phone holds or lets someone prescribe may import this file or
// read the three columns (label.guard.test.ts).
import { asc, eq } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import {
  NO_PROVIDER_KIND,
  PROVIDER_KIND_MESSAGES,
  PROVIDER_KIND_REFUSED,
  decideProviderKind,
  isTrainingStage,
  providerKindRequestValue,
  providerKindWords,
  sentFromProviderKindRequest,
  type HeldProviderKind,
  type ProviderKindAudience,
  type ProviderKindDecision,
  type ProviderKindFacts,
  type ProviderKindProfileField,
  type SentProviderKind,
} from "@firstline/shared/user";
import { providerKinds, specialtyFields, users } from "@/db/schema";

/** Anything that can read: the app's `db`, or a transaction. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type KindReader = Pick<PgDatabase<any, any, any>, "select">;

export interface CatalogueKind extends ProviderKindFacts {
  id: string;
}

/**
 * Every kind of the catalogue. The table holds the built-in rows only (no route writes it),
 * so this is a short, fixed list.
 */
export async function loadProviderKinds(handle: KindReader): Promise<CatalogueKind[]> {
  const rows = await handle
    .select({
      id: providerKinds.id,
      key: providerKinds.key,
      name: providerKinds.name,
      audience: providerKinds.audience,
      retiredAt: providerKinds.retiredAt,
      fieldId: providerKinds.fieldId,
      fieldInUse: specialtyFields.inUse,
    })
    .from(providerKinds)
    .leftJoin(specialtyFields, eq(specialtyFields.id, providerKinds.fieldId))
    .orderBy(asc(providerKinds.sort), asc(providerKinds.key));
  return rows.map((row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    audience: row.audience as ProviderKindAudience,
    // Offered: not retired, and its specialty field (when it has one) is in use.
    offered: row.retiredAt === null && (row.fieldId === null || row.fieldInUse === true),
  }));
}

export interface HeldKindOfAccount extends HeldProviderKind {
  /** The kind's name; null when not stated. */
  kindName: string | null;
}

/** What an account holds; "not stated" for an account that does not exist yet (`null`). */
export async function heldProviderKind(handle: KindReader, userId: string | null): Promise<HeldKindOfAccount> {
  if (userId === null) return { ...NO_PROVIDER_KIND, kindName: null };
  const [row] = await handle
    .select({
      kind: providerKinds.key,
      kindName: providerKinds.name,
      other: users.providerKindOther,
      stage: users.trainingStage,
    })
    .from(users)
    .leftJoin(providerKinds, eq(providerKinds.id, users.providerKindId))
    .where(eq(users.id, userId))
    .limit(1);
  return {
    kind: row?.kind ?? null,
    kindName: row?.kindName ?? null,
    other: row?.other ?? null,
    stage: isTrainingStage(row?.stage) ? row.stage : null,
  };
}

/**
 * For a relational query on `users` that returns whole rows or names the two columns:
 * `with: { ...PROVIDER_KIND_WITH }`, then heldKindOfRow(row).
 */
export const PROVIDER_KIND_WITH = { providerKind: { columns: { key: true, name: true } } } as const;

/** What a row read that way holds. */
export function heldKindOfRow(
  row:
    | {
        providerKind?: { key: string; name: string } | null;
        providerKindOther?: string | null;
        trainingStage?: string | null;
      }
    | null
    | undefined,
): HeldKindOfAccount {
  return {
    kind: row?.providerKind?.key ?? null,
    kindName: row?.providerKind?.name ?? null,
    other: row?.providerKindOther ?? null,
    stage: isTrainingStage(row?.trainingStage) ? row.trainingStage : null,
  };
}

/** The three fields as a profile answers them: the kind by its key; all null is "not stated". */
export function providerKindFields(held: HeldProviderKind) {
  return { providerKind: held.kind, providerKindOther: held.other, trainingStage: held.stage };
}

/** What to write on `users` for a decided value. */
export interface ProviderKindColumns {
  providerKindId: string | null;
  providerKindOther: string | null;
  trainingStage: string | null;
}

export type CheckedProviderKind =
  | {
      ok: true;
      changed: boolean;
      held: HeldKindOfAccount;
      value: HeldProviderKind;
      /** For `insert(users).values(...)` or `update(users).set(...)`; empty when nothing changes. */
      columns: Partial<ProviderKindColumns>;
      /** Before and after as people read them ("Not stated", "Doctor, in training"). */
      words: { before: string; after: string };
    }
  | Extract<ProviderKindDecision, { ok: false }>;

/**
 * May this account be given the kind and stage that were sent? Reads only. `userId` is null
 * for an account that does not exist yet; `accountType` is the account's type after the save.
 * The catalogue is read only when something is asked.
 */
export async function checkProviderKind(
  handle: KindReader,
  params: { userId: string | null; accountType: unknown; sent: SentProviderKind },
): Promise<CheckedProviderKind> {
  const { sent } = params;
  const held = await heldProviderKind(handle, params.userId);
  // The rules ask about one key at most, and only for a kind that is not the held one.
  const asksCatalogue = typeof sent.providerKind === "string" && sent.providerKind !== "" && sent.providerKind !== held.kind;
  const kinds = asksCatalogue ? await loadProviderKinds(handle) : [];
  const decision = decideProviderKind({
    accountType: params.accountType,
    held,
    sent,
    kindOf: (key) => kinds.find((kind) => kind.key === key) ?? null,
  });
  if (!decision.ok) return decision;
  const before = providerKindWords(held.kindName, held.stage, held.other);
  if (!decision.changed) return { ok: true, changed: false, held, value: decision.value, columns: {}, words: { before, after: before } };
  // The kind afterwards: a new one from the catalogue, or the held one (only its stage changed).
  const kept = decision.value.kind !== null && decision.value.kind === held.kind;
  const kind = kinds.find((row) => row.key === decision.value.kind) ?? null;
  const kindName = kept ? held.kindName : (kind?.name ?? null);
  return {
    ok: true,
    changed: true,
    held,
    value: decision.value,
    columns: {
      ...(kept ? {} : { providerKindId: kind?.id ?? null }),
      providerKindOther: decision.value.other,
      trainingStage: decision.value.stage,
    },
    words: { before, after: providerKindWords(kindName, decision.value.stage, decision.value.other) },
  };
}

export type CheckedProviderKindRequest =
  | (Extract<CheckedProviderKind, { ok: true }> & {
      /** What the request row keeps as asked, and as held now. */
      requestValue: ReturnType<typeof providerKindRequestValue>;
      currentValue: ReturnType<typeof providerKindRequestValue>;
    })
  | Extract<CheckedProviderKind, { ok: false }>;

/**
 * A change request for one of the two fields (POST /api/profile-update-requests, and again
 * when an admin approves it): may the account be given what it asks? Reads only.
 */
export async function checkProviderKindRequest(
  handle: KindReader,
  userId: string,
  field: ProviderKindProfileField,
  requestedValue: unknown,
): Promise<CheckedProviderKindRequest> {
  const sent = sentFromProviderKindRequest(field, requestedValue);
  if (!sent) {
    return {
      ok: false,
      message: field === "trainingStage" ? PROVIDER_KIND_MESSAGES.notAStage : PROVIDER_KIND_MESSAGES.notARequest,
      code: PROVIDER_KIND_REFUSED,
    };
  }
  const [account] = await handle
    .select({ accountType: users.accountType })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const checked = await checkProviderKind(handle, { userId, accountType: account?.accountType, sent });
  if (!checked.ok) return checked;
  return {
    ...checked,
    requestValue: providerKindRequestValue(field, checked.value),
    currentValue: providerKindRequestValue(field, checked.held),
  };
}

/**
 * The profile log's entries for a change, in the shape a request keeps: a change of the kind
 * (or of the typed profession) is one `providerKind` entry that carries the stage with it; a
 * change of the stage alone is a `trainingStage` entry. Kinds by their keys.
 */
export function providerKindLogChanges(
  held: HeldProviderKind,
  value: HeldProviderKind,
): Array<{ field: ProviderKindProfileField; oldValue: unknown; newValue: unknown }> {
  const field = providerKindFieldChanged(held, value);
  if (field === null) return [];
  return [{ field, oldValue: providerKindRequestValue(field, held), newValue: providerKindRequestValue(field, value) }];
}

/** Which of the two fields a change is: the kind (with its stage), the stage alone, or neither. */
export function providerKindFieldChanged(held: HeldProviderKind, value: HeldProviderKind): ProviderKindProfileField | null {
  if (held.kind !== value.kind || held.other !== value.other) return "providerKind";
  return held.stage !== value.stage ? "trainingStage" : null;
}

/**
 * The fields whose open requests an admin's direct change closes: a new kind closes a request
 * for the kind and one for the stage (a stage is a statement about that profession).
 */
export function requestFieldsClosedBy(held: HeldProviderKind, value: HeldProviderKind): ProviderKindProfileField[] {
  const field = providerKindFieldChanged(held, value);
  if (field === null) return [];
  return field === "providerKind" ? ["providerKind", "trainingStage"] : ["trainingStage"];
}
