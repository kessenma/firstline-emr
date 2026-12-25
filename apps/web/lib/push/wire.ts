// apps/web/lib/push/wire.ts
// The push gateway's request and answer shapes (docs/features/push-gateway/contract.md,
// POST /v1/push), and one call to it. No database here, so it is tested on its own.
import { PUSH_TOPIC } from "./config";

/** Items per request: the gateway takes 1 to 500. */
export const GATEWAY_BATCH_SIZE = 500;

/** A notice never waits longer than this for the gateway (plan, Edge cases). */
export const GATEWAY_TIMEOUT_MS = 5000;

/** Apple's limit on apns-collapse-id. */
const COLLAPSE_ID_MAX = 64;

/** A row of push_devices, as much as sending needs. */
export interface DeviceRow {
  id: string;
  userId: string;
  token: string;
  platform: "ios" | "android" | "ios_voip";
  environment: "dev" | "prod";
}

export interface GatewayItem {
  token: string;
  environment: "dev" | "prod";
  kind: "alert" | "voip";
  platform: "ios" | "android";
  alert?: { title: string; body: string; sound?: string; badge?: number };
  data?: Record<string, string>;
  collapse_id?: string;
  priority?: "high" | "normal";
  expires_in_s?: number;
}

export interface GatewayRequest {
  topic: string;
  items: GatewayItem[];
}

export type GatewayStatus = "sent" | "dead" | "retry" | "refused";

export interface GatewayResult {
  status: GatewayStatus;
  reason?: string;
}

/** What one POST /v1/push came to. */
export type PostOutcome =
  | { kind: "ok"; results: GatewayResult[] }
  /** Timeout, network error, 5xx, or an answer we can't read: try again later. */
  | { kind: "unreachable"; detail: string }
  /** 401/403: the gateway doesn't know this server's key. */
  | { kind: "key"; status: number }
  /** 503 {"error":"apple_key"}: the gateway has no Apple key. */
  | { kind: "apple_key" }
  /** Any other 4xx: a request this server got wrong. Not retried. */
  | { kind: "bad_request"; status: number; detail: string };

export interface AlertFields {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  collapseKey?: string;
  priority?: "high" | "normal";
  ttlMs?: number;
}

/**
 * The gateway takes string values only. Missing values are left out, numbers and
 * booleans become their text, anything else its JSON.
 */
export function stringData(data: Record<string, unknown> | undefined): Record<string, string> | undefined {
  if (!data) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null) continue;
    out[k] = typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function itemPlatform(row: DeviceRow): "ios" | "android" {
  return row.platform === "android" ? "android" : "ios";
}

/** One alert item per device (devices of the `ios`/`android` kinds only). */
export function alertItems(rows: DeviceRow[], content: AlertFields): GatewayItem[] {
  const data = stringData(content.data);
  return rows
    .filter((r) => r.platform === "ios" || r.platform === "android")
    .map((r) => ({
      token: r.token,
      environment: r.environment,
      kind: "alert" as const,
      platform: itemPlatform(r),
      alert: { title: content.title, body: content.body, sound: "default" },
      ...(data ? { data } : {}),
      ...(content.collapseKey ? { collapse_id: content.collapseKey.slice(0, COLLAPSE_ID_MAX) } : {}),
      ...(content.priority ? { priority: content.priority } : {}),
      ...(content.ttlMs !== undefined ? { expires_in_s: Math.max(0, Math.ceil(content.ttlMs / 1000)) } : {}),
    }));
}

/**
 * One ring item per PushKit device (`ios_voip` rows only). expires_in_s 0: Apple tries
 * once and doesn't store it, as the notifications server's voip.go does today; a stored
 * ring would show a call that ended minutes ago.
 */
export function ringItems(rows: DeviceRow[], payload: Record<string, string>): GatewayItem[] {
  return rows
    .filter((r) => r.platform === "ios_voip")
    .map((r) => ({
      token: r.token,
      environment: r.environment,
      kind: "voip" as const,
      platform: "ios" as const,
      data: payload,
      priority: "high" as const,
      expires_in_s: 0,
    }));
}

export function chunk<T>(list: T[], size = GATEWAY_BATCH_SIZE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function gatewayRequest(items: GatewayItem[]): GatewayRequest {
  return { topic: PUSH_TOPIC, items };
}

export interface PostOptions {
  url: string;
  key: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** POST /v1/push. Never throws. Logs nothing: the caller decides what to say. */
export async function postToGateway(body: GatewayRequest, opts: PostOptions): Promise<PostOutcome> {
  const f = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(`${opts.url}/v1/push`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(opts.timeoutMs ?? GATEWAY_TIMEOUT_MS),
    });
  } catch (error) {
    const name = (error as { name?: string })?.name;
    return { kind: "unreachable", detail: name === "TimeoutError" ? "timeout" : "network" };
  }

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  if (res.status === 401 || res.status === 403) return { kind: "key", status: res.status };
  if (res.status === 503 && (json as { error?: string } | null)?.error === "apple_key") return { kind: "apple_key" };
  if (res.status >= 500) return { kind: "unreachable", detail: `status ${res.status}` };
  if (res.status !== 200) {
    const error = (json as { error?: string } | null)?.error;
    return { kind: "bad_request", status: res.status, detail: typeof error === "string" ? error : "" };
  }

  const results = (json as { results?: unknown } | null)?.results;
  if (!Array.isArray(results) || results.length !== body.items.length) {
    return { kind: "unreachable", detail: "unreadable answer" };
  }
  const known = new Set<GatewayStatus>(["sent", "dead", "retry", "refused"]);
  return {
    kind: "ok",
    results: results.map((r) => {
      const status = (r as { status?: string })?.status as GatewayStatus;
      const reason = (r as { reason?: unknown })?.reason;
      return {
        // An answer we don't know is treated as "try again", never as sent.
        status: known.has(status) ? status : "retry",
        ...(typeof reason === "string" ? { reason } : {}),
      };
    }),
  };
}
