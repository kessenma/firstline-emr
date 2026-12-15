// apps/cli/src/commands/apiClients.ts
// `firstline api-clients list | add | edit <client> | revoke <client>` (Kyle, 2026-12-15: opened
// to command-line keys with their own `api-clients` scope, never ticked by default). Thin: the
// routes the API clients panel calls (/api/admin/data-exchange/api-clients), with the same checks
// and log rows. Registering a system decides who can read patient data, so "all patients" asks
// first as the panel does (--yes without a terminal), and revoking asks naming the system. Keys
// are public keys only: a file holding a private key is refused before anything is sent.

import { ExitCode, type ExitCodeValue } from "@firstline/shared/cli";
import { readFileSync } from "node:fs";
import { openSession, type Session } from "../auth";
import type { Handler } from "../main";
import { CliError, runCommand, type CommandContext } from "../output";
import { resolveMission, splitList, when } from "../openemr/support";

export const API_CLIENTS_PATH = "/api/admin/data-exchange/api-clients";

/**
 * The record types a client may read, in the server's order (apps/web/lib/fhir/api/types.ts →
 * API_RESOURCE_TYPES; apiClients.test.ts compares the two). New clients get all but the ones the
 * panel leaves unticked (UNTICKED_BY_DEFAULT, Q132).
 */
export const API_RESOURCE_TYPES = [
  "Patient",
  "Condition",
  "AllergyIntolerance",
  "MedicationRequest",
  "Procedure",
  "FamilyMemberHistory",
  "Encounter",
  "Observation",
  "DocumentReference",
  "CareTeam",
  "Organization",
  "Location",
  "Practitioner",
  "Group",
] as const;
export const UNTICKED_BY_DEFAULT: readonly string[] = ["Practitioner", "CareTeam"];

// ── Shapes (apps/web/lib/fhir/api/api.ts; the CLI can't import apps/web) ──

export interface ApiClientViewLike {
  id: string;
  name: string;
  contact: string | null;
  keySource: "jwks" | "url";
  keyIds: string[];
  keyHint: string | null;
  jwksUrl: string | null;
  allowPrivateAddress: boolean;
  resourceTypes: string[];
  bulkAllowed: boolean;
  patientScope: "all" | "missions";
  missionIds: string[];
  state: "active" | "revoked";
  createdAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  lastTokenAt: string | null;
  requests24h: number;
  refused24h: number;
  fhirBaseUrl: string;
  tokenUrl: string;
}

// ── Pieces without a terminal ──

/** `--types a,b` → the known types in the server's order; unknown names stop with exit 2. */
export function parseTypes(value: string): string[] {
  const asked = splitList(value);
  const known = new Map(API_RESOURCE_TYPES.map((t) => [t.toLowerCase(), t]));
  const unknown = asked.filter((t) => !known.has(t.toLowerCase()));
  if (unknown.length) {
    throw new CliError(ExitCode.Usage, `Unknown record type: ${unknown.join(", ")}. Known: ${API_RESOURCE_TYPES.join(", ")}`);
  }
  const set = new Set(asked.map((t) => known.get(t.toLowerCase())!));
  const types = API_RESOURCE_TYPES.filter((t) => set.has(t));
  if (!types.length) throw new CliError(ExitCode.Usage, "--types needs at least one record type.");
  return types;
}

export function defaultTypes(): string[] {
  return API_RESOURCE_TYPES.filter((t) => !UNTICKED_BY_DEFAULT.includes(t));
}

/** A key file's JSON (a JWK or a JWK set). Private key members are refused here already. */
export function readKeyFile(path: string, read: (p: string) => string = (p) => readFileSync(p, "utf8")): Record<string, unknown> {
  let text: string;
  try {
    text = read(path);
  } catch {
    throw new CliError(ExitCode.Usage, `Can't read ${path}.`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new CliError(ExitCode.Usage, `${path} isn't JSON. Give a public JWK or a JWK set ({"keys": [...]}).`);
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    throw new CliError(ExitCode.Usage, `${path} isn't a JWK or a JWK set.`);
  }
  const keys = Array.isArray((json as { keys?: unknown }).keys) ? ((json as { keys: unknown[] }).keys as unknown[]) : [json];
  if (keys.some((k) => k && typeof k === "object" && "d" in (k as Record<string, unknown>))) {
    throw new CliError(ExitCode.Usage, `${path} holds a private key. Give the system's public key only; its private key stays with it.`);
  }
  return json as Record<string, unknown>;
}

export function patientsText(c: Pick<ApiClientViewLike, "patientScope" | "missionIds">): string {
  if (c.patientScope === "all") return "all patients";
  return `${c.missionIds.length} mission${c.missionIds.length === 1 ? "" : "s"}`;
}

export function clientLines(c: ApiClientViewLike): string[] {
  const used = c.lastUsedAt ?? c.lastTokenAt;
  return [
    `${c.name}  (${c.state})`,
    `  Client id   ${c.id}`,
    ...(c.contact ? [`  Contact     ${c.contact}`] : []),
    `  Records     ${c.resourceTypes.join(", ")}`,
    `  Patients    ${patientsText(c)} · bulk export ${c.bulkAllowed ? "yes" : "no"}`,
    `  Key         ${c.keySource === "url" ? `from ${c.jwksUrl ?? ""}` : `${c.keyIds.join(", ") || "set"}${c.keyHint ? ` (${c.keyHint})` : ""}`}`,
    `  Last used   ${used ? when(used) : "never"} · last 24 h: ${c.requests24h} requests, ${c.refused24h} refused`,
    c.state === "revoked" ? `  Revoked     ${when(c.revokedAt)}` : `  Registered  ${when(c.createdAt)}`,
  ];
}

export function detailsLines(c: Pick<ApiClientViewLike, "id" | "fhirBaseUrl" | "tokenUrl">): string[] {
  return [`  Client id        ${c.id}`, `  FHIR base URL    ${c.fhirBaseUrl}`, `  Token URL (aud)  ${c.tokenUrl}`];
}

/** A client by id or exact name; a shared name stops with exit 2 listing the ids. */
export function findClient(clients: readonly ApiClientViewLike[], typed: string): ApiClientViewLike {
  const t = typed.trim();
  const byId = clients.find((c) => c.id.toLowerCase() === t.toLowerCase());
  if (byId) return byId;
  const byName = clients.filter((c) => c.name === t);
  const active = byName.filter((c) => c.state === "active");
  const pick = active.length ? active : byName;
  if (!pick.length) throw new CliError(ExitCode.NotFound, `No API client with this id or name: ${t}`);
  if (pick.length > 1) {
    throw new CliError(ExitCode.Usage, `${pick.length} API clients are named "${t}"; give one id instead:\n${pick.map((c) => `  ${c.id}`).join("\n")}`);
  }
  return pick[0];
}

// ── Commands ──

async function listClients(s: Session): Promise<ApiClientViewLike[]> {
  return (await s.api.request<{ clients: ApiClientViewLike[] }>(API_CLIENTS_PATH)).body.clients ?? [];
}

async function list(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const clients = await listClients(s);
  const sorted = [...clients].sort((a, b) => Number(a.state === "revoked") - Number(b.state === "revoked") || b.createdAt.localeCompare(a.createdAt));
  if (!sorted.length) ctx.out.line("No API clients. Until one is registered, the FHIR API stays off on this server.");
  for (const c of sorted) {
    for (const l of clientLines(c)) ctx.out.line(l);
    ctx.out.line("");
  }
  return ctx.out.finish(ExitCode.Ok, { data: { clients: sorted } });
}

async function ask(ctx: CommandContext, question: string, why: string): Promise<boolean> {
  if (ctx.options.yes === true) return true;
  if (!ctx.interactive) throw new CliError(ExitCode.Usage, `${why} needs a confirmation: run it in a terminal, or add --yes.`);
  const a = (await ctx.rt.prompt(`${question} [y/N] `))?.trim().toLowerCase();
  return a === "y" || a === "yes";
}

const ALL_PATIENTS_QUESTION = "This system may read every patient on this server, including patients added later. Allow that?";

/** The body for POST or PUT from the options; `current` is the client being edited. */
async function requestBody(ctx: CommandContext, s: Session, current: ApiClientViewLike | null): Promise<{ body: Record<string, unknown>; allTurnedOn: boolean }> {
  const o = ctx.options;
  const name = typeof o.name === "string" ? o.name.trim() : (current?.name ?? "");
  if (!name) throw new CliError(ExitCode.Usage, "Give the system a name: --name <name>.");
  const body: Record<string, unknown> = {
    name,
    contact: typeof o.contact === "string" ? o.contact : (current?.contact ?? null),
    resourceTypes: typeof o.types === "string" ? parseTypes(o.types) : (current?.resourceTypes ?? defaultTypes()),
    bulkAllowed: o.bulk === "yes" ? true : o.bulk === "no" ? false : (current?.bulkAllowed ?? true),
  };
  if (typeof o["key-file"] === "string") body.jwks = readKeyFile(o["key-file"]);
  if (typeof o["key-url"] === "string") {
    body.jwksUrl = o["key-url"];
    body.allowPrivateAddress = o["private-network"] === true;
  } else if (o["private-network"] === true) {
    if (!current || current.keySource !== "url") throw new CliError(ExitCode.Usage, "--private-network goes with a key URL (--key-url).");
    body.jwksUrl = current.jwksUrl;
    body.allowPrivateAddress = true;
  }

  const missionsTyped = Array.isArray(o.mission) ? o.mission.filter((m): m is string => typeof m === "string") : [];
  let allTurnedOn = false;
  if (o["all-patients"] === true) {
    body.patientScope = "all";
    allTurnedOn = current?.patientScope !== "all";
  } else if (missionsTyped.length) {
    const ids: string[] = [];
    for (const typed of missionsTyped) {
      const m = await resolveMission(s.api, typed);
      if (!ids.includes(m.id)) ids.push(m.id);
    }
    body.patientScope = "missions";
    body.missionIds = ids;
  } else if (current) {
    body.patientScope = current.patientScope;
    body.missionIds = current.missionIds;
  } else {
    throw new CliError(ExitCode.Usage, "Say which patients it may read: --mission <id or name> (repeatable) or --all-patients.");
  }
  if (body.patientScope === "all") body.confirmAllPatients = true;
  else body.missionIds ??= [];
  return { body, allTurnedOn };
}

async function add(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const { body, allTurnedOn } = await requestBody(ctx, s, null);
  if (allTurnedOn && !(await ask(ctx, ALL_PATIENTS_QUESTION, "--all-patients"))) {
    ctx.out.error("Nothing was registered.");
    return ctx.out.finish(ExitCode.Failed, { error: "Not confirmed" });
  }
  const c = (await s.api.request<ApiClientViewLike>(API_CLIENTS_PATH, { method: "POST", json: body })).body;
  ctx.out.line(`Registered "${c.name}". Give these to the other system:`);
  for (const l of detailsLines(c)) ctx.out.line(l);
  ctx.out.line("It signs in with its private key, which stays with it.");
  return ctx.out.finish(ExitCode.Ok, { data: { client: c } });
}

async function edit(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const current = findClient(await listClients(s), ctx.args.client);
  if (current.state === "revoked") throw new CliError(ExitCode.WrongState, `"${current.name}" is revoked and can't be changed. Register it again instead.`);
  const { body, allTurnedOn } = await requestBody(ctx, s, current);
  if (allTurnedOn && !(await ask(ctx, ALL_PATIENTS_QUESTION, "--all-patients"))) {
    ctx.out.error("Nothing was changed.");
    return ctx.out.finish(ExitCode.Failed, { error: "Not confirmed" });
  }
  const c = (await s.api.request<ApiClientViewLike>(`${API_CLIENTS_PATH}/${encodeURIComponent(current.id)}`, { method: "PUT", json: body })).body;
  ctx.out.line(`Saved "${c.name}". It applies from the system's next request.`);
  for (const l of clientLines(c)) ctx.out.line(l);
  return ctx.out.finish(ExitCode.Ok, { data: { client: c } });
}

async function revoke(ctx: CommandContext): Promise<ExitCodeValue> {
  const s = await openSession(ctx);
  const current = findClient(await listClients(s), ctx.args.client);
  if (current.state === "revoked") {
    ctx.out.line(`"${current.name}" was already revoked.`);
    return ctx.out.finish(ExitCode.Ok, { data: { client: current } });
  }
  const question = `Revoke ${current.name}? It stops reading at once: its sign-ins end and any export it is running is stopped and deleted. A revoked client can't be turned back on.`;
  if (!(await ask(ctx, question, `Revoking "${current.name}"`))) {
    ctx.out.error("Nothing was changed.");
    return ctx.out.finish(ExitCode.Failed, { error: "Not confirmed" });
  }
  const c = (await s.api.request<ApiClientViewLike>(`${API_CLIENTS_PATH}/${encodeURIComponent(current.id)}/revoke`, { method: "POST" })).body;
  ctx.out.line(`Revoked "${c.name}".`);
  return ctx.out.finish(ExitCode.Ok, { data: { client: c } });
}

export const API_CLIENT_HANDLERS: Record<string, Handler> = {
  "api-clients list": (parsed, io) => runCommand(parsed, io, list),
  "api-clients add": (parsed, io) => runCommand(parsed, io, add),
  "api-clients edit": (parsed, io) => runCommand(parsed, io, edit),
  "api-clients revoke": (parsed, io) => runCommand(parsed, io, revoke),
};
