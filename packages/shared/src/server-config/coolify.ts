// packages/shared/src/server-config/coolify.ts
//
// Links from Firstline's admin dashboard (web and app) into Coolify, built from
// FIRSTLINE_COOLIFY_URL and FIRSTLINE_COOLIFY_RESOURCE_PATH (set by the installer).

export interface CoolifyLinks {
  /** Coolify's dashboard. */
  dashboard: string;
  /** The Firstline resource, when its path is known. */
  resource: string | null;
  /** The resource's environment variables page, when its path is known. */
  environmentVariables: string | null;
  /** False when Coolify is only on plain HTTP (no domain yet). */
  https: boolean;
}

export function coolifyLinks(env: Record<string, string | undefined>): CoolifyLinks | null {
  const raw = env.FIRSTLINE_COOLIFY_URL?.trim();
  if (!raw) return null;
  let base: URL;
  try {
    base = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (base.protocol !== "http:" && base.protocol !== "https:") return null;
  const dashboard = base.origin;
  const path = env.FIRSTLINE_COOLIFY_RESOURCE_PATH?.trim().replace(/\/+$/, "");
  const validPath = path && /^\/project\/[\w-]+\/environment\/[\w-]+\/application\/[\w-]+$/.test(path) ? path : null;
  return {
    dashboard,
    resource: validPath ? `${dashboard}${validPath}` : null,
    environmentVariables: validPath ? `${dashboard}${validPath}/environment-variables` : null,
    https: base.protocol === "https:",
  };
}
