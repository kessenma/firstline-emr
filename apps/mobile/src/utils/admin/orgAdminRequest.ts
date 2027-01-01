// apps/mobile/src/utils/admin/orgAdminRequest.ts
//
// One request to an organization admin route (Appearance, Legal Documents; admin parity M6d),
// sent as JSON or as multipart form data. `adminApi` and `adminRequest` send JSON only; a logo
// upload needs a file part, built the way the phone's other uploads build it (licences, mission
// files): `{ uri, name, type }` in a FormData, the token as Bearer, and no Content-Type so the
// boundary is set for us.
//
// Answers a result instead of throwing. A refusal keeps the parsed body, because these routes
// put more than a sentence there: field `errors` (org-profile), `problems` (a publish the
// rules refuse) and `conflict` (someone else saved the draft first, 409). Status 0 = no
// answer. A 401 also tells AuthContext to check the session, as adminApi does.

import { TokenStorage } from '../../services/TokenStorage';
import { getApiUrl } from '../../config';
import { failureMessage, NO_CONNECTION_MESSAGE, parseJsonBody } from '../apiFailure';
import { sessionEvents } from '../../services/sessionEvents';

export type OrgAdminResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string; body: Record<string, unknown> | null };

/** A file picked on the phone, as React Native's FormData takes it. */
export interface PickedFile {
  uri: string;
  name: string;
  type: string;
}

export interface OrgAdminInit {
  method?: 'GET' | 'POST' | 'DELETE';
  /** Sent as JSON. */
  json?: unknown;
  /** Sent as multipart form data: each string as a field, a PickedFile as a file part. */
  form?: Record<string, string | PickedFile>;
}

/** The multipart body: strings as fields, files as `{ uri, name, type }` parts. */
export function formBody(fields: Record<string, string | PickedFile>): FormData {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (typeof value === 'string') body.append(name, value);
    // React Native reads a part with a `uri` as a file to stream from disk.
    else body.append(name, { uri: value.uri, name: value.name, type: value.type } as unknown as Blob);
  }
  return body;
}

export async function orgAdminRequest<T>(
  endpoint: string,
  init: OrgAdminInit = {},
  fallback = 'Request failed',
): Promise<OrgAdminResult<T>> {
  const token = TokenStorage.getAuthToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: string | FormData | undefined;
  if (init.form) {
    body = formBody(init.form);
  } else if (init.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.json);
  }
  let response: Response;
  try {
    response = await fetch(getApiUrl(endpoint), {
      method: init.method ?? 'GET',
      headers,
      ...(body !== undefined ? { body } : {}),
    });
  } catch {
    return { ok: false, status: 0, message: NO_CONNECTION_MESSAGE, body: null };
  }
  if (!response.ok) {
    if (response.status === 401) sessionEvents.emitUnauthorized();
    const text = await response.text().catch(() => '');
    const parsed = parseJsonBody(text);
    return {
      ok: false,
      status: response.status,
      message: failureMessage(response.status, parsed ?? text, fallback),
      body: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null,
    };
  }
  try {
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return {
      ok: false,
      status: response.status,
      message: "The server gave an answer the app doesn't understand.",
      body: null,
    };
  }
}
