// apps/web/components/adminDashboard/sections/data-exchange/connectionApi.ts
// Browser client for the OpenEMR connection routes (shapes in lib/fhir/remote/api.ts) and the
// automatic sending routes (lib/fhir/autosend/api.ts).

import type { JobView } from "@/lib/fhir/jobs/api";
import {
  AUTO_SEND_ROUTES,
  type AutoSendSettingsRequest,
  type AutoSendStatus,
  type QueueListResponse,
  type StartChoiceResponse,
  type TickAnswer,
} from "@/lib/fhir/autosend/api";
import type { OutboxState, StartChoice } from "@/lib/fhir/autosend/types";
import type {
  CertificateCheckRequest,
  CertificateCheckResponse,
  ConnectionResponse,
  ConnectionView,
  ConnectRequest,
  ReadinessResponse,
  ReadinessRow,
  SendRequest,
  SendSelection,
  TestResponse,
} from "@/lib/fhir/remote/api";
import { DataExchangeError, messageForStatus } from "./dataExchangeApi";

export const CONNECTION_BASE = "/api/admin/data-exchange/connection";
export const SIGN_IN_PATH = `${CONNECTION_BASE}/sign-in`;

/** The routes add plain-words notes from the checks and the sign-in return address. */
export type ConnectionResult = ConnectionResponse & { notes?: string[]; callbackUrl?: string | null };

/** An error from a connection route: status, the env setting when not set up, and details. */
export class ConnectionError extends DataExchangeError {
  setting: string | null;
  constructor(message: string, status: number, details: string[] = [], setting: string | null = null) {
    super(message, status, details);
    this.name = "ConnectionError";
    this.setting = setting;
  }
}

async function request<T>(path: string, init: RequestInit, token?: string): Promise<T> {
  return requestAt<T>(`${CONNECTION_BASE}${path}`, init, token);
}

async function requestAt<T>(url: string, init: RequestInit, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers, credentials: "same-origin" });
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    let body: { error?: string; details?: string[]; setting?: string } = {};
    try {
      body = await res.json();
    } catch {
      // not JSON
    }
    throw new ConnectionError(body.error || messageForStatus(res.status), res.status, body.details ?? [], body.setting ?? null);
  }
  return (await res.json()) as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const connectionApi = {
  /** A 503 (not set up) comes back as { configured: false } instead of throwing. */
  get: async (token?: string): Promise<ConnectionResult> => {
    try {
      return await request<ConnectionResult>("", { method: "GET" }, token);
    } catch (err) {
      if (err instanceof ConnectionError && err.status === 503) {
        return { connection: null, configured: false, notes: [] };
      }
      throw err;
    }
  },
  connect: (body: ConnectRequest, token?: string) => request<ConnectionResult>("", json("POST", body), token),
  update: (
    body:
      | { documentCategory: string }
      | { caCertificate: string | null }
      | { pinnedCertificate: { fingerprint256: string } | null },
    token?: string,
  ) =>
    request<ConnectionResult>("", json("PATCH", body), token),
  disconnect: (token?: string) => request<void>("", { method: "DELETE" }, token),
  /** "Check certificate" (Q35): a typed address before connecting, else the connected server. */
  checkCertificate: (body: CertificateCheckRequest, token?: string) =>
    request<CertificateCheckResponse>("/certificate", json("POST", body), token),
  test: (what: "pull" | "send", token?: string) => request<TestResponse>("/test", json("POST", { what }), token),
  /** Mission for the patients the pull creates (null: none), as with a file import (Q55). */
  pull: (missionId: string | null, token?: string) =>
    request<{ job: JobView }>("/pull", json("POST", missionId ? { missionId } : {}), token).then((r) => r.job),
  readiness: (selection: SendSelection, token?: string) =>
    request<ReadinessResponse>("/readiness", json("POST", selection), token),
  send: (body: SendRequest, token?: string) => request<{ job: JobView }>("/send", json("POST", body), token).then((r) => r.job),
};

/** Automatic sending (Phase 6). Errors come back as ConnectionError with the route's words. */
export const autoSendApi = {
  status: (token?: string) => requestAt<AutoSendStatus>(AUTO_SEND_ROUTES.status, { method: "GET" }, token),
  update: (body: AutoSendSettingsRequest, token?: string) =>
    requestAt<AutoSendStatus>(AUTO_SEND_ROUTES.status, json("PUT", body), token),
  start: (choice: StartChoice, token?: string) =>
    requestAt<StartChoiceResponse>(AUTO_SEND_ROUTES.start, json("POST", { choice }), token),
  pause: (token?: string) => requestAt<AutoSendStatus>(AUTO_SEND_ROUTES.pause, { method: "POST" }, token),
  resume: (token?: string) => requestAt<AutoSendStatus>(AUTO_SEND_ROUTES.resume, { method: "POST" }, token),
  retry: (patientId: string | null, token?: string) =>
    requestAt<AutoSendStatus>(AUTO_SEND_ROUTES.retry, json("POST", patientId ? { patientId } : {}), token),
  tick: (token?: string) => requestAt<TickAnswer>(AUTO_SEND_ROUTES.adminTick, { method: "POST" }, token),
  list: (state: OutboxState, cursor: string | null, token?: string) =>
    requestAt<QueueListResponse>(
      `${AUTO_SEND_ROUTES.patients}?state=${encodeURIComponent(state)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      { method: "GET" },
      token,
    ),
};

export type { CertificateCheckResponse, ConnectionView, ReadinessResponse, ReadinessRow, SendSelection, TestResponse };
