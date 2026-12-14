// apps/web/lib/oidc-config.ts
// Settings the admin sign-in (OIDC) provider needs before it can start.

/** A setting the admin sign-in provider needs is missing or unusable. */
export class OidcConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OidcConfigError';
  }
}

/**
 * Keys for the provider's cookies: OIDC_PROVIDER_SECRET, else NEXTAUTH_SECRET
 * (every install sets that one for web sign-in). With neither set the provider
 * doesn't start: there is no built-in default key.
 */
export function getOidcCookieKeys(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const key = env.OIDC_PROVIDER_SECRET?.trim() || env.NEXTAUTH_SECRET?.trim();
  if (!key) {
    throw new OidcConfigError(
      'Admin sign-in (OIDC) needs OIDC_PROVIDER_SECRET or NEXTAUTH_SECRET to be set on the web app.',
    );
  }
  return [key];
}

/** Zitadel's callback path for a generic OIDC identity provider. */
export const ZITADEL_CALLBACK_PATH = '/ui/login/login/externalidp/callback';

type Env = Record<string, string | undefined>;

// Literal reads, so the server-config registry test sees each variable.
function clientEnv(): Env {
  return {
    OIDC_ZITADEL_CLIENT_ID: process.env.OIDC_ZITADEL_CLIENT_ID,
    ZITADEL_CALLBACK_URL: process.env.ZITADEL_CALLBACK_URL,
    ZITADEL_DOMAIN: process.env.ZITADEL_DOMAIN,
    NODE_ENV: process.env.NODE_ENV,
  };
}

/** The client id Zitadel uses with Firstline's admin sign-in (there is one client). */
export function getOidcClientId(env: Env = clientEnv()): string {
  return env.OIDC_ZITADEL_CLIENT_ID?.trim() || 'firstline-emr-oidc';
}

/**
 * The callback addresses registered for that client; sign-in sends codes only
 * to these. ZITADEL_CALLBACK_URL (several may be given, comma-separated), else
 * Zitadel's callback on ZITADEL_DOMAIN (identity.firstline.care when unset).
 * Outside production, a local Zitadel on localhost:8080 is registered too.
 */
export function getRegisteredRedirectUris(env: Env = clientEnv()): string[] {
  const configured = (env.ZITADEL_CALLBACK_URL ?? '')
    .split(',')
    .map((uri) => uri.trim())
    .filter(Boolean);
  const domain = env.ZITADEL_DOMAIN?.trim() || 'identity.firstline.care';
  const uris = configured.length > 0 ? configured : [`https://${domain}${ZITADEL_CALLBACK_PATH}`];
  if (env.NODE_ENV !== 'production') uris.push(`http://localhost:8080${ZITADEL_CALLBACK_PATH}`);
  return [...new Set(uris)];
}

/** True only for an exact match with a registered callback address. */
export function isRegisteredRedirectUri(uri: unknown, env: Env = clientEnv()): uri is string {
  return typeof uri === 'string' && getRegisteredRedirectUris(env).includes(uri);
}
