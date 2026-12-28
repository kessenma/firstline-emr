// lib/my-cases/query.ts
// Reading ids, days and mission ids from a route's URL or body (400 invalid when wrong).
import { isUuid, isValidDay, missionIdOf } from "@firstline/shared/my-cases";
import { invalid } from "./http";

/** `missionId` of a query: absent, empty or `org` = the organization (null). */
export function readMissionId(value: string | null | undefined): string | null {
  const id = missionIdOf(value ?? null);
  if (id !== null && !isUuid(id)) throw invalid(["missionId must be a mission id, or org"]);
  return id;
}

export function readDay(value: string | null, name: string): string | undefined {
  if (value === null || value === "") return undefined;
  if (!isValidDay(value)) throw invalid([`${name} must be a day (YYYY-MM-DD)`]);
  return value;
}

export function readId(value: string): string {
  if (!isUuid(value)) throw invalid(["id must be a uuid"]);
  return value;
}
