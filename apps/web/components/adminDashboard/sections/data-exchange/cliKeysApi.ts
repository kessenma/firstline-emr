// apps/web/components/adminDashboard/sections/data-exchange/cliKeysApi.ts
// Browser client for the command-line key admin routes (shapes in @firstline/shared/cli).

import type { CliKeyListResponse, CliKeyView, CreateCliKeyRequest, CreateCliKeyResponse } from "@firstline/shared/cli";
import { DataExchangeError, messageForStatus } from "./dataExchangeApi";

const BASE = "/api/admin/data-exchange/cli-keys";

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
    const fallback = res.status === 404 ? "That key no longer exists." : messageForStatus(res.status);
    throw new DataExchangeError(body.error || fallback, res.status, body.details ?? []);
  }
  return (await res.json()) as T;
}

export const cliKeysApi = {
  list: (token?: string) => request<CliKeyListResponse>("", { method: "GET" }, token).then((r) => r.keys),
  create: (body: CreateCliKeyRequest, token?: string) =>
    request<CreateCliKeyResponse>("", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, token),
  revoke: (id: string, token?: string) => request<CliKeyView>(`/${encodeURIComponent(id)}`, { method: "DELETE" }, token),
};
