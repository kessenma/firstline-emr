// lib/fhir/remote/openemrInfo.ts
// OpenEMR facts that FHIR metadata doesn't carry.
//   - Its own API sits next to the FHIR base: …/apis/<site>/fhir → …/apis/<site>/api.
//   - Its version: 8.6.0's CapabilityStatement has `software.name` but no `software.version`
//     (checked on the test server 2026-12-13), so the version is read from `GET /api/version`,
//     which needs a sign-in with `api:oemr` (the send sign-in; the pull token can't).

import type { RemoteHttp } from "./http";
import { RemoteError } from "./types";

/** OpenEMR's own API base from its FHIR base. */
export function openEmrApiBase(fhirBaseUrl: string): string {
  const u = new URL(fhirBaseUrl);
  const path = u.pathname.replace(/\/+$/, "");
  if (!/\/fhir$/.test(path)) {
    throw new RemoteError("version", "OpenEMR's own API can't be found from this address (it should end in /fhir)");
  }
  u.pathname = path.replace(/\/fhir$/, "/api");
  return u.toString().replace(/\/+$/, "");
}

/** "8.6.0" from `/api/version`'s `{v_major, v_minor, v_patch, v_realpatch}` (bare or under `data`). */
export function versionFromApi(json: unknown): string | null {
  const obj = json && typeof json === "object" ? (json as Record<string, unknown>) : null;
  const v = (obj?.data && typeof obj.data === "object" ? obj.data : obj) as Record<string, unknown> | null;
  if (!v || v.v_major === undefined || v.v_minor === undefined) return null;
  const parts = [v.v_major, v.v_minor, v.v_patch ?? 0].map((x) => Number(x));
  if (parts.some((n) => !Number.isInteger(n) || n < 0)) return null;
  const real = Number(v.v_realpatch ?? 0);
  return `${parts.join(".")}${Number.isInteger(real) && real > 0 ? `.${real}` : ""}`;
}

/** The OpenEMR version, or null when the server doesn't answer it (older or not OpenEMR). */
export async function fetchOpenEmrVersion(http: RemoteHttp, bearer: string): Promise<string | null> {
  try {
    const res = await http.request("GET", http.url(`${openEmrApiBase(http.baseUrl)}/version`, "OpenEMR version"), {
      headers: { Accept: "application/json", Authorization: `Bearer ${bearer}` },
    });
    if (res.status !== 200) {
      await res.text();
      return null;
    }
    return versionFromApi(await res.json());
  } catch (e) {
    if (e instanceof RemoteError && e.kind === "transient") throw e;
    return null;
  }
}
