// apps/web/components/adminDashboard/sections/data-exchange/apiClientsApi.ts
// Browser client for the FHIR API client admin routes (shapes in lib/fhir/api/api.ts → Admin).

import { API_ROUTES, type ApiClientListResponse, type ApiClientRequest, type ApiClientView } from "@/lib/fhir/api/api";
import type { ApiExportListResponse } from "@/lib/fhir/jobs/api";
import { DataExchangeError, messageForStatus } from "./dataExchangeApi";

const BASE = API_ROUTES.adminClients;

async function request<T>(path: string, init: RequestInit, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${BASE}${path}`, { ...init, headers, credentials: "same-origin" });
  if (!res.ok) {
    let body: { error?: string; details?: string[] } = {};
    try {
      body = await res.json();
    } catch {
      // not JSON
    }
    const fallback = res.status === 404 ? "That client no longer exists." : messageForStatus(res.status);
    throw new DataExchangeError(body.error || fallback, res.status, body.details ?? []);
  }
  return (await res.json()) as T;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const apiClientsApi = {
  list: (token?: string) => request<ApiClientListResponse>("", { method: "GET" }, token).then((r) => r.clients),
  /** The clients' bulk exports, newest first (`more`: older ones exist). */
  exports: (limit: number, token?: string) =>
    request<ApiExportListResponse>(`/exports?limit=${encodeURIComponent(String(limit))}`, { method: "GET" }, token),
  create: (body: ApiClientRequest, token?: string) => request<ApiClientView>("", json("POST", body), token),
  update: (id: string, body: ApiClientRequest, token?: string) =>
    request<ApiClientView>(`/${encodeURIComponent(id)}`, json("PUT", body), token),
  revoke: (id: string, token?: string) => request<ApiClientView>(`/${encodeURIComponent(id)}/revoke`, json("POST"), token),
};
