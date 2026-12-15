// apps/cli/src/recipe/recipe.ts
// What `firstline openemr recipe` prints (OpenEMR plan, Phase 8 → CD11, "The OpenEMR side: the
// recipe"): the four OpenEMR settings Firstline needs, as Docker variables (the official image
// writes every OPENEMR_SETTING_<name> into `globals` on each start, OF8) or as SQL (other
// installs, and the 7.x images, which ignore those variables), then the screen steps that stay in
// OpenEMR on purpose (enabling the two API clients writes OpenEMR's own audit entry, OF9). The
// setup script (setupScript.ts) uses the same lines, so the two can't disagree.

/** The three switches Firstline needs on ("1"), as OpenEMR names them in `globals`. */
export const API_SWITCHES = ["rest_api", "rest_fhir_api", "rest_system_scopes_api"] as const;
/** OpenEMR's "Site Address Override": the address its OAuth and FHIR answers name. */
export const SITE_ADDRESS_SETTING = "site_addr_oath";
/** Every `globals` row the recipe and the script touch, and nothing else. */
export const RECIPE_SETTINGS = [...API_SWITCHES, SITE_ADDRESS_SETTING] as const;

/** Shown when no OpenEMR is connected yet and no --address was given. */
export const PLACEHOLDER_ADDRESS = "https://openemr.example.org";

const CLIENTS_PATH = "Admin → System → API Clients";
export const PULL_CLIENT = "Firstline (pull)";
export const SEND_CLIENT = "Firstline (send)";
export const PRESCRIPTION_SCOPE = "user/prescription.crds";

/**
 * OpenEMR's own address from what Firstline stores or an admin types: the FHIR base
 * (".../apis/default/fhir") or the site itself. Query, fragment and trailing slashes dropped.
 * Null when it isn't an http(s) address.
 */
export function siteAddressOf(input: string): string | null {
  let v = input.trim();
  if (!v) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = `https://${v}`;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const path = url.pathname.replace(/\/+$/, "").replace(/\/apis\/[^/]+(\/fhir)?$/i, "");
  return `${url.protocol}//${url.host}${path}`;
}

/**
 * The address goes into SQL and a shell script, so only plain URL characters are allowed: no
 * quotes, spaces, `$`, backslashes, `?`, `#` or `@`. Returns the problem, or null when it is fine.
 */
export function addressProblem(address: string): string | null {
  if (!/^https?:\/\//.test(address)) return "OpenEMR's address must start with https:// (or http:// for a test server)";
  if (!/^https?:\/\/[A-Za-z0-9._~:/%-]+$/.test(address)) {
    return "OpenEMR's address can only hold letters, digits and . _ ~ : / % - (no spaces, quotes, ?, # or @)";
  }
  if (address.length > 255) return "OpenEMR's address is too long";
  return null;
}

/** For SQL: single quotes doubled (addressProblem already refuses them; belt and braces). */
const sqlString = (v: string) => `'${v.replace(/'/g, "''")}'`;

/** The Docker lines, in compose `environment:` mapping form (as the plan prints them). */
export function dockerLines(address: string): string[] {
  return [
    ...API_SWITCHES.map((name) => `OPENEMR_SETTING_${name}: 1`),
    `OPENEMR_SETTING_${SITE_ADDRESS_SETTING}: ${sqlString(address)}`,
  ];
}

/** The SQL for other installs and the 7.x images: two UPDATEs of `globals`, nothing else. */
export function sqlLines(address: string): string[] {
  const names = API_SWITCHES.map(sqlString).join(", ");
  return [
    `UPDATE globals SET gl_value = '1'`,
    `  WHERE gl_name IN (${names});`,
    `UPDATE globals SET gl_value = ${sqlString(address)} WHERE gl_name = '${SITE_ADDRESS_SETTING}';`,
  ];
}

export interface ClientIds {
  pull?: string | null;
  send?: string | null;
}

const idNote = (id: string | null | undefined) => (id ? ` (client id ${id})` : "");

/**
 * The steps that stay in OpenEMR's screen, numbered from `first`, then the next Firstline
 * commands. `connected` false adds the connect step: the clients exist only after it.
 */
export function screenSteps(opts: { first: number; connected: boolean; address: string; clients?: ClientIds }): string[] {
  let n = opts.first;
  const lines: string[] = [];
  if (!opts.connected) {
    lines.push(`${n++}. Here: firstline openemr connect ${opts.address}`);
    lines.push(`   It registers the two API clients below in OpenEMR.`);
  }
  lines.push(`${n++}. In OpenEMR: ${CLIENTS_PATH} → Edit "${PULL_CLIENT}"${idNote(opts.clients?.pull)} → Enable Client.`);
  lines.push(
    `${n++}. Same for "${SEND_CLIENT}"${idNote(opts.clients?.send)}; add ${PRESCRIPTION_SCOPE} if it isn't listed (Add Scopes, Save Scopes).`,
  );
  lines.push(`${n++}. Back here: firstline openemr test pull && firstline openemr sign-in && firstline openemr test send`);
  return lines;
}

export type RecipePart = "all" | "docker" | "sql";

export interface RecipeInput {
  /** OpenEMR's own address (site_addr_oath). */
  address: string;
  part: RecipePart;
  /** An OpenEMR server is connected (the clients are registered). */
  connected: boolean;
  clients?: ClientIds;
  /** The address is the placeholder: say so at the top. */
  placeholder?: boolean;
}

/** The recipe as printed (lines, no trailing newline). */
export function recipeLines(input: RecipeInput): string[] {
  const out: string[] = [];
  if (input.placeholder) {
    out.push(`# No OpenEMR is connected yet: replace ${input.address} with OpenEMR's address,`);
    out.push(`# or run firstline openemr recipe --address <OpenEMR's address>.`);
    out.push("");
  }
  if (input.part !== "sql") {
    out.push("# 1. Settings (Docker image): add to the OpenEMR service's environment, then restart it.");
    out.push("#    The image writes them on every start, so they win over Admin → Config → Connectors.");
    out.push(...dockerLines(input.address));
    if (input.part === "docker") return out;
    out.push("");
  }
  out.push("# 1. Settings (other installs, and OpenEMR 7.x images): run once in OpenEMR's database.");
  out.push(...sqlLines(input.address));
  if (input.part === "sql") return out;
  out.push("");
  out.push("# Or: firstline openemr recipe --script > setup-openemr.sh, then read it and run it on the");
  out.push("#     OpenEMR host (a dry run unless given --apply).");
  out.push("");
  for (const l of screenSteps({ first: 2, connected: input.connected, address: input.address, clients: input.clients })) {
    out.push(`# ${l}`);
  }
  return out;
}
