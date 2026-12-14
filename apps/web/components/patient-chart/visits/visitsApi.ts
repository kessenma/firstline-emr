// apps/web/components/patient-chart/visits/visitsApi.ts
// Browser-side calls to /api/patient/{id}/encounters and /observations. Shapes come from the
// shared contract (`@firstline/shared/visits` → api.ts), so web and phone can't drift.
import type {
  CreateObservationsRequest,
  CreateObservationsResponse,
  EncounterInput,
  EncounterResponse,
  EncounterRow,
  EncounterSummary,
  EncountersResponse,
  ObservationResponse,
  ObservationRow,
  ObservationsResponse,
  RestoreEncounterResponse,
  UpdateEncounterRequest,
  UpdateObservationRequest,
} from "@firstline/shared/visits";

export class VisitsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "VisitsApiError";
  }
}

async function readError(res: Response, fallback: string): Promise<VisitsApiError> {
  let message = fallback;
  try {
    const body = await res.json();
    const details = Array.isArray(body?.details) ? body.details : [];
    if (details.length) message = details.join("; ");
    else if (typeof body?.error === "string") message = body.error;
  } catch {
    // Body wasn't JSON; keep the fallback.
  }
  return new VisitsApiError(message, res.status);
}

const base = (patientId: string) => `/api/patient/${encodeURIComponent(patientId)}`;

async function send<T>(url: string, init: RequestInit, fallback: string): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: init.body ? { "Content-Type": "application/json" } : undefined,
  });
  if (!res.ok) throw await readError(res, fallback);
  return (await res.json()) as T;
}

/** Visits newest first, each with its observation count and linked note ids. */
export async function fetchEncounters(patientId: string): Promise<EncounterSummary[]> {
  const data = await send<EncountersResponse>(
    `${base(patientId)}/encounters`,
    { method: "GET" },
    "Couldn't load the visits",
  );
  return Array.isArray(data?.encounters) ? data.encounters : [];
}

/** Vitals and lab results of every visit, newest first. */
export async function fetchObservations(patientId: string): Promise<ObservationRow[]> {
  const data = await send<ObservationsResponse>(
    `${base(patientId)}/observations`,
    { method: "GET" },
    "Couldn't load the vitals and lab results",
  );
  return Array.isArray(data?.observations) ? data.observations : [];
}

export async function createEncounter(patientId: string, input: EncounterInput): Promise<EncounterRow> {
  const data = await send<EncounterResponse>(
    `${base(patientId)}/encounters`,
    { method: "POST", body: JSON.stringify(input) },
    "Couldn't save the visit",
  );
  return data.encounter;
}

export async function updateEncounter(
  patientId: string,
  encounterId: string,
  patch: UpdateEncounterRequest,
): Promise<EncounterRow> {
  const data = await send<EncounterResponse>(
    `${base(patientId)}/encounters/${encodeURIComponent(encounterId)}`,
    { method: "PATCH", body: JSON.stringify(patch) },
    "Couldn't update the visit",
  );
  return data.encounter;
}

/**
 * Brings back a visit removed within the last RESTORE_WINDOW_MINUTES, with the vitals and labs
 * removed with it (Q95). 403 for someone other than the remover or an admin; 409 after the window.
 */
export async function restoreEncounter(patientId: string, encounterId: string): Promise<RestoreEncounterResponse> {
  return send<RestoreEncounterResponse>(
    `${base(patientId)}/encounters/${encodeURIComponent(encounterId)}/restore`,
    { method: "POST" },
    "Couldn't bring the visit back",
  );
}

export async function createObservations(
  patientId: string,
  req: CreateObservationsRequest,
): Promise<CreateObservationsResponse> {
  return send<CreateObservationsResponse>(
    `${base(patientId)}/observations`,
    { method: "POST", body: JSON.stringify(req) },
    "Couldn't save the measurements",
  );
}

export async function updateObservation(
  patientId: string,
  observationId: string,
  patch: UpdateObservationRequest,
): Promise<ObservationRow> {
  const data = await send<ObservationResponse>(
    `${base(patientId)}/observations/${encodeURIComponent(observationId)}`,
    { method: "PATCH", body: JSON.stringify(patch) },
    "Couldn't update the measurement",
  );
  return data.observation;
}

/** Marks the row entered_in_error; the server never hard-deletes. */
/** Undoes the removal of one reading within the window (Q108). 403/409 carry the server's reason. */
export async function restoreObservation(patientId: string, observationId: string): Promise<ObservationRow> {
  const data = await send<ObservationResponse>(
    `${base(patientId)}/observations/${encodeURIComponent(observationId)}/restore`,
    { method: "POST" },
    "Couldn't bring the reading back",
  );
  return data.observation;
}

export async function removeObservation(patientId: string, observationId: string): Promise<ObservationRow> {
  const data = await send<ObservationResponse>(
    `${base(patientId)}/observations/${encodeURIComponent(observationId)}`,
    { method: "DELETE" },
    "Couldn't remove the measurement",
  );
  return data.observation;
}
