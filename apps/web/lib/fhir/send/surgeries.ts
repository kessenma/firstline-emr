// lib/fhir/send/surgeries.ts
// A surgery list item → an entry on OpenEMR's surgery list through its own API (O11, V17; FHIR
// Procedure has no write, V4). P3-G's SendSurgery, called by the send step (execute.ts).
//
// - external_identifiers (resource type Procedure): external id = the entry's uuid (its FHIR
//   Procedure id), alt id = its numeric row id (what PUT takes), version = its `modifydate` as
//   OpenEMR's own API gives it (local time, no zone; it changes on every update), last_synced_at
//   = the item's `updated_at` as sent (so a later edit here is sent next time).
// - D10: only entries Firstline created are updated (the step passes only those). Before an
//   update the entry's `modifydate` is compared with the stored one; a difference is "changed
//   in OpenEMR" unless the admin chose overwrite.
// - Crash safety (send/types.ts): a pending link is written before the create. A pending link
//   found later (or left by a create whose answer was lost) means the entry may exist: the
//   patient's surgeries are listed and an unlinked one with the same title and date, created
//   after the pending link, is adopted. None: created again. Several, or no way to tell when an
//   entry was made: "failed", the pending link stays, nothing is created twice.
// - OpenEMR's list API stores title, begdate, enddate and diagnosis only (not comments), so a
//   surgery entered in error is marked in its title.
// - Safe to call again after a transient error (execute.ts retries by calling again): the link
//   is re-read from the store, so a create that may have landed is looked for first.

import { RemoteError } from "../remote/types";
import { hasListReads, type OpenEmrListRow } from "../remote/openemrApi";
import type { SendItemReport } from "../jobs/types";
import type { Patient } from "../types";
import { parseTimestamp } from "../dates";
import { clean } from "../text";
import { ITEM_REASONS } from "./execute";
import { fitTitle, listDate, PLAN_REASONS } from "./plan";
import type { ExternalLink, SendSurgery, SendSurgeryArgs } from "./types";
import { SEND_RESOURCE_TYPE } from "./types";

const TYPE = SEND_RESOURCE_TYPE.surgery;
/** How far before the pending link's time a found entry may have been made (clock skew). */
export const RECOVERY_SKEW_MS = 10 * 60_000;
/** Title prefix of a surgery entered in error that was sent before (its list has no status). */
export const REMOVED_TITLE_PREFIX = "Removed in Firstline (entered in error): ";

export interface SurgeryEntry {
  title: string;
  begdate: string | null;
  enddate: string | null;
}

/** What goes to OpenEMR for this item. */
export function surgeryEntry(item: SendSurgeryArgs["item"]): SurgeryEntry {
  const text = item.status === "entered_in_error" ? `${REMOVED_TITLE_PREFIX}${clean(item.text) ?? ""}` : item.text;
  return {
    title: fitTitle(text).title,
    begdate: listDate(item.startDate),
    enddate: item.status === "entered_in_error" ? null : listDate(item.endDate),
  };
}

function sameTitle(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = clean(a)?.toLowerCase();
  return !!x && x === clean(b)?.toLowerCase();
}

/** Same day, or both without a date. */
function sameDay(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = clean(a)?.slice(0, 10) ?? null;
  const y = clean(b)?.slice(0, 10) ?? null;
  return x === y;
}

/** `Y-m-d H:i:s` (OpenEMR local time) read as if it were UTC, in ms. */
function naiveMs(value: string | null | undefined): number | null {
  const v = clean(value);
  if (!v || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(v)) return null;
  const t = Date.parse(`${v.slice(0, 10)}T${v.slice(11, 19)}Z`);
  return Number.isFinite(t) ? t : null;
}

function syncedAtOf(args: SendSurgeryArgs): Date {
  return parseTimestamp(args.item.updatedAt ?? null) ?? args.now();
}

const refused = (localId: string, err: RemoteError): SendItemReport => ({
  kind: "surgery",
  localId,
  outcome: "refused",
  reason: `OpenEMR refused it: ${err.message}`,
});

/**
 * OpenEMR's list dates are local time without a zone. Its own-API patient `last_updated` and the
 * FHIR Patient's `meta.lastUpdated` are the same instant, so their difference is the offset.
 */
async function clockOffsetMs(args: SendSurgeryArgs): Promise<number | null> {
  const api = args.api;
  if (!hasListReads(api)) return null;
  try {
    const [local, patient] = await Promise.all([
      api.patientLocalUpdatedAt(args.patientExternalId),
      args.fhir.read<Patient>("Patient", args.patientExternalId),
    ]);
    const a = naiveMs(local);
    const b = Date.parse(patient.meta?.lastUpdated ?? "");
    if (a === null || !Number.isFinite(b)) return null;
    return a - b;
  } catch (err) {
    if (err instanceof RemoteError && (err.kind === "auth" || err.kind === "connection" || err.kind === "transient")) throw err;
    return null;
  }
}

type Found = { status: "found"; row: OpenEmrListRow } | { status: "none" | "ambiguous" | "cannot" };

/** Look for the entry an interrupted create may have made. */
async function findInterrupted(args: SendSurgeryArgs, link: ExternalLink, entry: SurgeryEntry): Promise<Found> {
  const api = args.api;
  if (!hasListReads(api)) return { status: "cannot" };
  const rows = await api.listSurgeries(args.pid);
  const alike = rows.filter((r) => sameTitle(r.title, entry.title) && sameDay(r.begdate, entry.begdate));
  if (!alike.length) return { status: "none" };
  const offset = await clockOffsetMs(args);
  if (offset === null) return { status: "cannot" };
  const since = link.createdAt.getTime() - RECOVERY_SKEW_MS;
  const recent = alike.filter((r) => {
    const made = naiveMs(r.date);
    return made !== null && made - offset >= since;
  });
  // Several, or only look-alikes older than the pending link (someone else's entries):
  // ambiguous, so nothing is linked or created by guesswork.
  if (recent.length !== 1) return { status: "ambiguous" };
  return { status: "found", row: recent[0] };
}

async function create(args: SendSurgeryArgs, entry: SurgeryEntry): Promise<SendItemReport> {
  const { api, links, item } = args;
  await links.markPending(TYPE, item.id);
  let created;
  try {
    created = await api.createSurgery(args.pid, entry);
  } catch (err) {
    if (err instanceof RemoteError && (err.kind === "validation" || err.kind === "version" || err.kind === "not_found")) {
      // Refused: nothing was made there.
      await links.dropPending(TYPE, item.id);
      return refused(item.id, err);
    }
    // Transient / auth / connection, or a crash: the pending link stays; a later call looks.
    throw err;
  }
  let version: string | null = created.lastUpdated;
  if (!version && hasListReads(api)) {
    const row = await api.getSurgery(args.pid, created.altId ?? created.id).catch(() => null);
    version = row?.modifydate ?? null;
  }
  await links.save(TYPE, item.id, {
    externalId: created.id,
    altId: created.altId,
    version,
    syncedAt: syncedAtOf(args),
  });
  return { kind: "surgery", localId: item.id, outcome: "created" };
}

export const sendSurgery: SendSurgery = async (args) => {
  const { api, links, item } = args;
  const entry = surgeryEntry(item);
  if ([...entry.title].length < 2) {
    return { kind: "surgery", localId: item.id, outcome: "not_sent", reason: PLAN_REASONS.shortTitle };
  }
  // The store is the truth (a retried call gets the same args after a pending link was written).
  const stored = (await links.load([item.id])).find((l) => l.resourceType === TYPE) ?? null;
  const link = stored ?? args.link;

  if (link && !link.owned) {
    return { kind: "surgery", localId: item.id, outcome: "unchanged", reason: PLAN_REASONS.fromOpenEmr };
  }

  if (!link) return create(args, entry);

  if (link.pending) {
    const found = await findInterrupted(args, link, entry);
    if (found.status === "found") {
      await links.save(TYPE, item.id, {
        externalId: found.row.uuid ?? found.row.id,
        altId: found.row.id,
        version: found.row.modifydate,
        // Synced as of the interrupted send: a later edit here is sent next time.
        syncedAt: link.createdAt,
      });
      return { kind: "surgery", localId: item.id, outcome: "created", reason: ITEM_REASONS.recovered };
    }
    if (found.status === "none") {
      await links.dropPending(TYPE, item.id);
      return create(args, entry);
    }
    return {
      kind: "surgery",
      localId: item.id,
      outcome: "failed",
      reason: found.status === "ambiguous" ? ITEM_REASONS.recoverAmbiguous : ITEM_REASONS.recoverCannot,
    };
  }

  // Update an entry Firstline created (D10).
  const rowId = link.altId ?? link.externalId;
  let changedThere = false;
  if (hasListReads(api)) {
    const current = await api.getSurgery(args.pid, rowId);
    if (!current) return { kind: "surgery", localId: item.id, outcome: "failed", reason: ITEM_REASONS.goneThere };
    changedThere = !!link.version && !!current.modifydate && current.modifydate !== link.version;
  }
  if (changedThere && !args.overwrite) {
    return { kind: "surgery", localId: item.id, outcome: "changed_there", reason: ITEM_REASONS.changedThere };
  }
  let result;
  try {
    result = await api.updateSurgery(args.pid, rowId, entry);
  } catch (err) {
    if (err instanceof RemoteError && err.kind === "not_found") {
      return { kind: "surgery", localId: item.id, outcome: "failed", reason: ITEM_REASONS.goneThere };
    }
    if (err instanceof RemoteError && (err.kind === "validation" || err.kind === "version")) return refused(item.id, err);
    throw err;
  }
  let version: string | null = result.lastUpdated;
  if (!version && hasListReads(api)) version = (await api.getSurgery(args.pid, rowId).catch(() => null))?.modifydate ?? null;
  await links.touch(TYPE, item.id, { version, syncedAt: syncedAtOf(args) });
  return changedThere
    ? { kind: "surgery", localId: item.id, outcome: "updated", reason: ITEM_REASONS.overwrote }
    : { kind: "surgery", localId: item.id, outcome: "updated" };
};
