// lib/fhir/api/bulk/params.ts
//
// Pure checks of a bulk export kick-off (Phase 7 → Bulk export flow; Bulk Data S5, S6): the
// `Prefer` header, the parameters offered (`_outputFormat`, `_since`, `_until`, `_type`), and
// which resource types the export holds. Unsupported or unknown parameters answer 400 unless the
// client sent `Prefer: handling=lenient` (then they are ignored and named in an information line).
// No database, no clock.

import { parseInstant, preferLenient } from "../rules";
import { API_RESOURCE_TYPES, PATIENT_RESOURCE_TYPES, type ApiErrorCode, type ExportLevel } from "../types";

/** `_outputFormat` values meaning NDJSON (S5). */
export const NDJSON_FORMATS = ["application/fhir+ndjson", "application/ndjson", "ndjson"] as const;

/** Parameters this server takes on a GET kick-off. */
export const KICKOFF_PARAMS = ["_outputFormat", "_since", "_until", "_type"] as const;

/** Types a system-level export can hold: every API type with an export source (not Group, RD21). */
export const SYSTEM_EXPORT_TYPES: readonly string[] = API_RESOURCE_TYPES.filter((t) => t !== "Group");

/**
 * Types a Patient or Group export can hold: the patients' own records (the Patient compartment);
 * the organization, missions and staff are system-level only.
 */
export const PATIENT_EXPORT_TYPES: readonly string[] = PATIENT_RESOURCE_TYPES;

export function exportTypesFor(level: ExportLevel): readonly string[] {
  return level === "system" ? SYSTEM_EXPORT_TYPES : PATIENT_EXPORT_TYPES;
}

export type KickoffCheck =
  | {
      ok: true;
      types: string[];
      since: Date | null;
      until: Date | null;
      /** Content-free information lines for the manifest's `error` file. */
      notes: string[];
    }
  | { ok: false; code: ApiErrorCode; detail: string };

/** `respond-async` in the Prefer header (S6: the kick-off requires it). */
export function preferRespondAsync(prefer: string | null | undefined): boolean {
  if (!prefer) return false;
  return prefer
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .includes("respond-async");
}

/** A parameter name the client sent, safe to repeat in a message (else a neutral phrase). */
function nameOf(raw: string): string {
  return /^[A-Za-z_.\-]{1,40}$/.test(raw) ? raw : "a parameter";
}

/**
 * Checks a kick-off. `readable` are the types the token and the client row allow now (read
 * permission); requested types outside them are left out with an information line, and an export
 * with nothing left is refused (403).
 */
export function checkKickoff(args: {
  level: ExportLevel;
  search: URLSearchParams;
  prefer: string | null;
  readable: readonly string[];
}): KickoffCheck {
  if (!preferRespondAsync(args.prefer)) {
    return { ok: false, code: "bad_request", detail: "Send the header Prefer: respond-async." };
  }
  const lenient = preferLenient(args.prefer);
  const notes: string[] = [];
  const ignored = new Set<string>();

  for (const key of new Set(args.search.keys())) {
    if ((KICKOFF_PARAMS as readonly string[]).includes(key)) continue;
    if (!lenient) return { ok: false, code: "unsupported", detail: `Parameter: ${nameOf(key)}.` };
    ignored.add(nameOf(key));
  }

  const formats = args.search.getAll("_outputFormat");
  for (const f of formats) {
    if (!(NDJSON_FORMATS as readonly string[]).includes(f.trim().toLowerCase())) {
      return { ok: false, code: "unsupported", detail: "Only NDJSON output is offered." };
    }
  }

  const instant = (name: "_since" | "_until"): Date | null | "bad" => {
    const values = args.search.getAll(name);
    if (values.length === 0) return null;
    if (values.length > 1) return "bad";
    return parseInstant(values[0]) ?? "bad";
  };
  const since = instant("_since");
  if (since === "bad") return { ok: false, code: "bad_request", detail: "_since must be one FHIR instant." };
  const until = instant("_until");
  if (until === "bad") return { ok: false, code: "bad_request", detail: "_until must be one FHIR instant." };
  if (since && until && until.getTime() <= since.getTime()) {
    return { ok: false, code: "bad_request", detail: "_until must be after _since." };
  }

  const levelTypes = exportTypesFor(args.level);
  const asked = args.search
    .getAll("_type")
    .flatMap((v) => v.split(","))
    .map((t) => t.trim())
    .filter(Boolean);
  let wanted: string[];
  if (asked.length) {
    wanted = [];
    for (const t of asked) {
      if (levelTypes.includes(t)) {
        if (!wanted.includes(t)) wanted.push(t);
        continue;
      }
      if (!lenient) return { ok: false, code: "unsupported", detail: `Type not exported here: ${nameOf(t)}.` };
      ignored.add(`_type=${nameOf(t)}`);
    }
  } else {
    wanted = [...levelTypes];
  }
  const types = levelTypes.filter((t) => wanted.includes(t) && args.readable.includes(t));
  const leftOut = levelTypes.filter((t) => wanted.includes(t) && !args.readable.includes(t));
  if (types.length === 0) return { ok: false, code: "forbidden", detail: "" };
  if (asked.length && leftOut.length) {
    notes.push(`Left out because this client may not read them: ${leftOut.join(", ")}.`);
  }
  if (ignored.size) notes.push(`Ignored (not supported here): ${[...ignored].join(", ")}.`);
  return { ok: true, types, since, until, notes };
}
