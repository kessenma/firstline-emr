// apps/cli/src/lookup.ts
// Missions given on the command line by id or exact name (OpenEMR plan, Phase 8 → Commands):
// resolved by the lookup route (GET /api/admin/data-exchange/lookup, a read with no log row). An
// unknown mission is exit 4; a name shared by several missions stops with their ids (exit 2).

import { ExitCode, type LookupResponse } from "@firstline/shared/cli";
import type { HttpClient } from "./http";
import { CliError } from "./output";

export const LOOKUP_PATH = "/api/admin/data-exchange/lookup";

export async function resolveMissions(api: HttpClient, refs: readonly string[]): Promise<Array<{ id: string; name: string }>> {
  if (!refs.length) return [];
  const query = new URLSearchParams();
  for (const r of refs) query.append("mission", r);
  const answer = (await api.request<LookupResponse>(`${LOOKUP_PATH}?${query}`)).body;
  const out: Array<{ id: string; name: string }> = [];
  for (const ref of refs) {
    const row = answer?.missions?.find((m) => m.name === ref);
    const matches = row?.matches ?? [];
    if (matches.length === 0) throw new CliError(ExitCode.NotFound, `No mission "${ref}" (give its id or exact name).`);
    if (matches.length > 1) {
      throw new CliError(
        ExitCode.Usage,
        `"${ref}" is the name of ${matches.length} missions: ${matches.map((m) => m.id).join(", ")}. Give the id instead.`,
      );
    }
    if (!out.some((m) => m.id === matches[0].id)) out.push(matches[0]);
  }
  return out;
}

/** The repeatable --mission values. */
export function missionRefs(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}
