// Version ids and ETags of the read-only FHIR API (P7-ETAG). Pure; made-up resources only.
import { describe, expect, test } from "bun:test";
import type { FhirResource } from "fhir/r4";
import {
  contentVersionId,
  etagFor,
  ifNoneMatchHits,
  versionIdForTime,
  versionIdOf,
  withVersionId,
  withVersionIds,
} from "./version";

const patient = (lastUpdated?: string): FhirResource => ({
  resourceType: "Patient",
  id: "00000000-0000-4000-8000-000000000001",
  meta: { source: "https://emr.example.org", ...(lastUpdated ? { lastUpdated } : {}) },
  name: [{ family: "Testperson", given: ["Ada"] }],
});

describe("version ids", () => {
  test("from meta.lastUpdated: milliseconds in base 36, so a later change is a new id", () => {
    const t = "2026-12-14T10:00:00.123Z";
    expect(versionIdForTime(t)).toBe(Date.parse(t).toString(36));
    expect(versionIdOf(patient(t))).toBe(Date.parse(t).toString(36));
    expect(versionIdOf(patient("2026-12-14T10:00:00.124Z"))).not.toBe(versionIdOf(patient(t)));
    // The same instant written with an offset is the same version.
    expect(versionIdForTime("2026-12-14T11:00:00.123+01:00")).toBe(versionIdForTime(t));
    expect(versionIdForTime("not a date")).toBeNull();
    expect(versionIdForTime(undefined)).toBeNull();
  });

  test("without a change time: a hash of the content (meta left out), stable across key order", () => {
    const a = patient();
    const v = versionIdOf(a);
    expect(v).toMatch(/^h[0-9a-z]{1,13}$/);
    expect(contentVersionId({ ...a, meta: { source: "elsewhere" } })).toBe(v);
    const reordered = { name: (a as { name: unknown }).name, id: a.id, resourceType: a.resourceType };
    expect(contentVersionId(reordered)).toBe(v);
    expect(versionIdOf({ ...a, name: [{ family: "Testperson", given: ["Ben"] }] } as FhirResource)).not.toBe(v);
  });

  test("withVersionId puts versionId first in meta, keeps the rest, leaves the input alone", () => {
    const input = patient("2026-12-14T10:00:00.000Z");
    const out = withVersionId(input);
    expect(Object.keys(out.meta!)).toEqual(["versionId", "source", "lastUpdated"]);
    expect(out.meta!.versionId).toBe(Date.parse("2026-12-14T10:00:00.000Z").toString(36));
    expect(input.meta).not.toHaveProperty("versionId");
    // A stale versionId (from elsewhere) is replaced, not kept.
    const stale = withVersionId({ ...input, meta: { ...input.meta, versionId: "1" } } as FhirResource);
    expect(stale.meta!.versionId).toBe(out.meta!.versionId);
    expect(withVersionIds([input, patient()]).map((r) => typeof r.meta?.versionId)).toEqual(["string", "string"]);
  });
});

describe("ETag and If-None-Match", () => {
  test("weak ETag", () => {
    expect(etagFor("mj3k2x0a")).toBe('W/"mj3k2x0a"');
  });

  test("weak comparison: W/ or not, in a list, or *; anything else misses", () => {
    expect(ifNoneMatchHits('W/"mj3k2x0a"', "mj3k2x0a")).toBe(true);
    expect(ifNoneMatchHits('"mj3k2x0a"', "mj3k2x0a")).toBe(true);
    expect(ifNoneMatchHits('W/"old1", W/"mj3k2x0a"', "mj3k2x0a")).toBe(true);
    expect(ifNoneMatchHits("*", "mj3k2x0a")).toBe(true);
    expect(ifNoneMatchHits('W/"old1"', "mj3k2x0a")).toBe(false);
    expect(ifNoneMatchHits("mj3k2x0a", "mj3k2x0a")).toBe(false);
    expect(ifNoneMatchHits('W/"mj3k2x0a', "mj3k2x0a")).toBe(false);
    expect(ifNoneMatchHits("", "mj3k2x0a")).toBe(false);
    expect(ifNoneMatchHits(null, "mj3k2x0a")).toBe(false);
  });
});
