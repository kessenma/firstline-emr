// lib/fhir/jobs/confirm.ts
// Reading the confirm-import body and filling in the admin's decisions. Pure.

import type { ConfirmImportRequest } from "./api";
import type { PossibleDuplicate } from "./types";

/** An error the route turns into `{ error, details? }` with this status. */
export class JobApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: string[],
  ) {
    super(message);
    this.name = "JobApiError";
  }
}

export function parseConfirmBody(body: unknown): ConfirmImportRequest {
  if (body == null) return {};
  if (typeof body !== "object" || Array.isArray(body)) {
    throw new JobApiError(400, "Invalid request body");
  }
  const decisions = (body as { decisions?: unknown }).decisions;
  if (decisions === undefined) return {};
  if (!Array.isArray(decisions)) throw new JobApiError(400, "decisions must be a list");
  const details: string[] = [];
  const out: NonNullable<ConfirmImportRequest["decisions"]> = [];
  decisions.forEach((d, i) => {
    const key = (d as { incomingKey?: unknown } | null)?.incomingKey;
    const decision = (d as { decision?: unknown } | null)?.decision;
    if (typeof key !== "string" || (decision !== "merge" && decision !== "new")) {
      details.push(`decisions[${i}] needs incomingKey and decision "merge" or "new"`);
    } else out.push({ incomingKey: key, decision });
  });
  if (details.length) throw new JobApiError(400, "Invalid decisions", details);
  return { decisions: out };
}

/** Fill every possible duplicate with the admin's choice ("new" when none was sent). */
export function resolveDecisions(
  possible: PossibleDuplicate[],
  sent: NonNullable<ConfirmImportRequest["decisions"]>,
): { duplicates: Array<PossibleDuplicate & { decision: "merge" | "new" }>; unknownKeys: string[] } {
  const byKey = new Map(sent.map((d) => [d.incomingKey, d.decision]));
  const known = new Set(possible.map((p) => p.incomingKey));
  const unknownKeys = [...byKey.keys()].filter((k) => !known.has(k));
  const duplicates = possible.map((p) => ({ ...p, decision: byKey.get(p.incomingKey) ?? "new" }));
  return { duplicates, unknownKeys };
}
