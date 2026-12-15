// apps/web/lib/errorSummary.ts
// A short description of an error for the server log. The text of an error
// can carry what must not reach a log: a failed database query quotes the
// statement and its values (a password hash, a reset link). Routes that
// handle passwords log this instead: the kind of error and, when there is
// one, its code (a Postgres SQLSTATE such as 23505, or ECONNREFUSED).
const CODE = /^[0-9A-Z_]{3,32}$/;

function codeOf(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const code = (value as { code?: unknown }).code;
  return typeof code === "string" && CODE.test(code) ? code : null;
}

export function errorSummary(error: unknown): string {
  if (!(error instanceof Error)) return `non-error value (${typeof error})`;
  const name = /^[A-Za-z]{1,64}$/.test(error.name) ? error.name : "Error";
  const code = codeOf(error) ?? codeOf((error as { cause?: unknown }).cause);
  return code ? `${name} (${code})` : name;
}
