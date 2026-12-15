// apps/web/lib/oidc-log.ts
// Server-side log lines for admin sign-in (OIDC) failures. Callers get a
// generic message; the log keeps the error's kind and message, without query
// parameters or email addresses.

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** One line describing an error, with query parameters and email addresses removed. */
export function describeErrorForLog(error: unknown): string {
  if (!(error instanceof Error)) {
    return typeof error === 'string' ? redact(error) : 'non-error value thrown';
  }
  const code = (error as { code?: unknown }).code;
  const kind = typeof code === 'string' && code ? `${error.name} ${code}` : error.name;
  const parts = [`${kind}: ${redact(error.message)}`];
  // Drizzle wraps the database error; its own message names the constraint or column.
  const cause = (error as { cause?: unknown }).cause;
  if (cause instanceof Error && cause.message) {
    parts.push(`cause: ${redact(cause.message)}`);
  }
  return parts.join(' | ');
}

function redact(message: string): string {
  // Drizzle query errors end with "params: <values>", which can hold emails and names.
  const withoutParams = message.split(/\n?\s*params:/)[0];
  return withoutParams.replace(EMAIL, '[email]').replace(/\s+/g, ' ').trim().slice(0, 500);
}

/** Logs an OIDC failure for the server's logs, labelled with where it happened. */
export function logOidcError(where: string, error: unknown): void {
  console.error(`OIDC ${where}: ${describeErrorForLog(error)}`);
}
