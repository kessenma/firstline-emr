// lib/fhir/bundle.ts
//
// Build a `collection` Bundle for a file export; read a Bundle, a single resource or NDJSON
// (bulk export output) back into resources for import.

import type { Bundle, BundleEntry, Clock, FhirContext, FhirResource } from "./types";
import { fhirBaseUrl } from "./systems";
import { toFhirInstant } from "./dates";

export interface CollectionBundleOptions extends FhirContext {
  clock: Clock;
  /** Bundle id. Optional; a file export can leave it out. */
  id?: string;
}

/** `<server>/api/fhir/<type>/<id>`, so relative references inside the Bundle resolve. */
export function entryFullUrl(serverUrl: string, resource: FhirResource): string {
  if (!resource.id) throw new Error(`A ${resource.resourceType} in a Bundle needs an id`);
  return `${fhirBaseUrl(serverUrl)}/${resource.resourceType}/${resource.id}`;
}

/**
 * A `collection` Bundle of the given resources, in the given order. Throws when two resources
 * share a type and id, which would make the file ambiguous.
 */
export function buildCollectionBundle(
  resources: readonly FhirResource[],
  options: CollectionBundleOptions,
): Bundle {
  const seen = new Set<string>();
  const entry: BundleEntry[] = resources.map((resource) => {
    const fullUrl = entryFullUrl(options.serverUrl, resource);
    if (seen.has(fullUrl)) throw new Error(`Duplicate ${resource.resourceType} in Bundle`);
    seen.add(fullUrl);
    return { fullUrl, resource };
  });
  const bundle: Bundle = {
    resourceType: "Bundle",
    type: "collection",
    timestamp: toFhirInstant(options.clock()),
    entry,
  };
  if (options.id) bundle.id = options.id;
  return bundle;
}

/** One resource per line, for bulk files. */
export function toNdjson(resources: readonly FhirResource[]): string {
  return resources.map((r) => JSON.stringify(r)).join("\n") + (resources.length ? "\n" : "");
}

export interface ReadIssue {
  /** 1-based line for NDJSON, entry index (0-based) for a Bundle. */
  at: number;
  /** Content-free reason. */
  message: string;
}

export interface ReadResult {
  resources: FhirResource[];
  issues: ReadIssue[];
}

function isResource(value: unknown): value is FhirResource {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as { resourceType?: unknown }).resourceType === "string" &&
    /^[A-Z][A-Za-z]+$/.test((value as { resourceType: string }).resourceType)
  );
}

/**
 * Resources out of a parsed Bundle (any Bundle type), or the resource itself when it isn't a
 * Bundle. Nested Bundles inside entries are flattened one level deep.
 */
export function readBundle(json: unknown): ReadResult {
  const issues: ReadIssue[] = [];
  if (!isResource(json))
    return { resources: [], issues: [{ at: 0, message: "Not a FHIR resource" }] };
  if (json.resourceType !== "Bundle") return { resources: [json], issues };

  const resources: FhirResource[] = [];
  (json.entry ?? []).forEach((entry, i) => {
    const resource = (entry as BundleEntry).resource;
    if (!isResource(resource)) {
      issues.push({ at: i, message: "Entry has no resource" });
      return;
    }
    if (resource.resourceType === "Bundle") {
      const inner = readBundle(resource);
      resources.push(...inner.resources);
      issues.push(...inner.issues.map((x) => ({ at: i, message: `Nested bundle: ${x.message}` })));
      return;
    }
    resources.push(resource);
  });
  return { resources, issues };
}

/** Resources out of NDJSON text: one JSON resource per line; blank lines are skipped. */
export function readNdjson(text: string): ReadResult {
  const resources: FhirResource[] = [];
  const issues: ReadIssue[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      issues.push({ at: i + 1, message: "Line is not valid JSON" });
      return;
    }
    if (!isResource(parsed)) {
      issues.push({ at: i + 1, message: "Line is not a FHIR resource" });
      return;
    }
    resources.push(parsed);
  });
  return { resources, issues };
}

/**
 * Reads a file's text whatever its form: a JSON Bundle, a single JSON resource, or NDJSON.
 * Strips a UTF-8 byte-order mark first.
 */
export function readFhirText(text: string): ReadResult {
  const body = text.replace(/^\uFEFF/, "");
  try {
    return readBundle(JSON.parse(body));
  } catch {
    return readNdjson(body);
  }
}

/** Resources grouped by type, in first-seen order. */
export function groupByType(resources: readonly FhirResource[]): Map<string, FhirResource[]> {
  const groups = new Map<string, FhirResource[]>();
  for (const r of resources) {
    const list = groups.get(r.resourceType);
    if (list) list.push(r);
    else groups.set(r.resourceType, [r]);
  }
  return groups;
}
