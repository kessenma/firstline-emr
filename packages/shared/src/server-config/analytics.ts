// packages/shared/src/server-config/analytics.ts
//
// The analytics console's address for the admin dashboards (web and app), built from
// NEXT_PUBLIC_ANALYTICS_URL. Only the address: the console's passphrase is a secret of the
// server and is never part of this answer (admin-parity D8).

import type { CoolifyLinks } from "./coolify";

export interface AnalyticsLink {
  /** The console's address, as set on the server. */
  url: string;
  /** False when the console is only on plain HTTP. */
  https: boolean;
}

/** The analytics console's address, or null when none is set or it isn't a web address. */
export function analyticsLink(env: Record<string, string | undefined>): AnalyticsLink | null {
  const raw = env.NEXT_PUBLIC_ANALYTICS_URL?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  return { url: url.toString(), https: url.protocol === "https:" };
}

/** What GET /api/admin/GET/server-links answers. */
export interface ServerLinksAnswer {
  coolify: CoolifyLinks | null;
  analytics: AnalyticsLink | null;
}
