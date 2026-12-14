// apps/web/components/adminDashboard/sections/data-exchange/apiClientsDisplay.ts
// Words and defaults the API clients panel shows (phase-7-fhir-api.md → Admin screen). Pure, so
// the wording and the form rules are tested without a browser. Short and plain on purpose.

import type { ApiClientRequest, ApiClientView } from "@/lib/fhir/api/api";
import { API_RESOURCE_TYPES, UNTICKED_BY_DEFAULT, type ApiResourceType, type PatientScope } from "@/lib/fhir/api/types";
import { typeLabel } from "./jobDisplay";

/** Where the other system's people read how to connect (P7-F writes the page). */
export const API_DOCS_URL = "https://docs.firstline.care/openemr/api/";

/** The sentence the All-patients confirm shows (Q131). */
export const ALL_PATIENTS_WARNING = "This system will read every patient on this server.";

export function apiTypeLabel(t: ApiResourceType): string {
  if (t === "Group") return "Missions (as groups)";
  return typeLabel(t);
}

/** Ticked when registering (Q132: Practitioner and CareTeam unticked; Group ticked). */
export function defaultResourceTypes(): ApiResourceType[] {
  return API_RESOURCE_TYPES.filter((t) => !UNTICKED_BY_DEFAULT.includes(t));
}

/** "All 14", "3 of 14". */
export function typesSummary(types: readonly string[]): string {
  const total = API_RESOURCE_TYPES.length;
  return types.length >= total ? `All ${total}` : `${types.length} of ${total}`;
}

/** "All patients", "Amman mission", "Amman mission, Irbid mission", "4 missions". */
export function patientsSummary(scope: PatientScope, missionIds: readonly string[], names: ReadonlyMap<string, string>): string {
  if (scope === "all") return "All patients";
  const known = missionIds.map((id) => names.get(id) ?? "A removed mission");
  if (known.length === 0) return "No missions";
  if (known.length <= 2) return known.join(", ");
  return `${known.length} missions`;
}

/** "Never", or the time. `format` is the panel's date formatter. */
export function lastUsedText(iso: string | null, format: (iso: string) => string): string {
  return iso ? format(iso) : "Never";
}

/** "12 requests · 1 refused" over the last 24 hours. */
export function usageText(v: Pick<ApiClientView, "requests24h" | "refused24h">): string {
  const req = v.requests24h === 1 ? "1 request" : `${v.requests24h} requests`;
  return v.refused24h > 0 ? `${req} · ${v.refused24h} refused` : req;
}

/** The register / edit form. */
export interface ApiClientDraft {
  name: string;
  contact: string;
  keyMode: "paste" | "url";
  /** The pasted text; empty on edit = keep the key. */
  jwksText: string;
  jwksUrl: string;
  allowPrivateAddress: boolean;
  resourceTypes: ApiResourceType[];
  bulkAllowed: boolean;
  patientScope: PatientScope;
  missionIds: string[];
}

export function emptyDraft(): ApiClientDraft {
  return {
    name: "",
    contact: "",
    keyMode: "paste",
    jwksText: "",
    jwksUrl: "",
    allowPrivateAddress: false,
    resourceTypes: defaultResourceTypes(),
    bulkAllowed: true,
    patientScope: "missions",
    missionIds: [],
  };
}

/** The form for an existing client: the key isn't sent back, so the paste box starts empty. */
export function draftFrom(v: ApiClientView): ApiClientDraft {
  return {
    name: v.name,
    contact: v.contact ?? "",
    keyMode: v.keySource === "url" ? "url" : "paste",
    jwksText: "",
    jwksUrl: v.jwksUrl ?? "",
    allowPrivateAddress: v.allowPrivateAddress,
    resourceTypes: [...v.resourceTypes],
    bulkAllowed: v.bulkAllowed,
    patientScope: v.patientScope,
    missionIds: [...v.missionIds],
  };
}

export type DraftCheck = { ok: true; body: ApiClientRequest } | { ok: false; message: string };

/**
 * Turns the form into the request, or says what is missing. The server checks everything again;
 * this only catches what the admin can fix before sending (empty fields, JSON that doesn't parse).
 * `editing`: an empty paste box keeps the key; an unchanged URL is sent as is.
 */
export function draftToRequest(d: ApiClientDraft, opts: { editing?: ApiClientView | null; confirmAllPatients?: boolean } = {}): DraftCheck {
  const editing = opts.editing ?? null;
  if (!d.name.trim()) return { ok: false, message: "Give the system a name." };
  if (d.resourceTypes.length === 0) return { ok: false, message: "Choose at least one record type." };
  if (d.patientScope === "missions" && d.missionIds.length === 0) return { ok: false, message: "Choose at least one mission." };
  const body: ApiClientRequest = {
    name: d.name.trim(),
    contact: d.contact.trim() || null,
    resourceTypes: [...d.resourceTypes],
    bulkAllowed: d.bulkAllowed,
    patientScope: d.patientScope,
    missionIds: d.patientScope === "missions" ? [...d.missionIds] : [],
  };
  if (d.patientScope === "all") body.confirmAllPatients = !!opts.confirmAllPatients;
  if (d.keyMode === "paste") {
    const text = d.jwksText.trim();
    if (!text) {
      // Editing a pasted key and leaving the box empty keeps it.
      if (!(editing && editing.keySource === "jwks")) return { ok: false, message: "Paste the public key." };
    } else {
      try {
        body.jwks = JSON.parse(text) as ApiClientRequest["jwks"];
      } catch {
        return { ok: false, message: "The key isn't valid JSON. Paste the public key set (JWKS) or one public key (JWK)." };
      }
    }
  } else {
    if (!d.jwksUrl.trim()) return { ok: false, message: "Give the key set URL." };
    body.jwksUrl = d.jwksUrl.trim();
    body.allowPrivateAddress = d.allowPrivateAddress;
  }
  return { ok: true, body };
}

/** Does saving this draft need the All-patients confirm (Q131)? Only when it turns All on. */
export function needsAllPatientsConfirm(d: ApiClientDraft, editing: ApiClientView | null): boolean {
  return d.patientScope === "all" && editing?.patientScope !== "all";
}
