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
