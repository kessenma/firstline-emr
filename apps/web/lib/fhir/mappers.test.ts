import { describe, expect, test } from "bun:test";
import {
  buildCollectionBundle,
  groupByType,
  readBundle,
  readFhirText,
  readNdjson,
  toNdjson,
} from "./bundle";
import { organizationFromFhir, organizationToFhir } from "./organization";
import { locationFromFhir, locationToFhir } from "./location";
import { formatHumanName, practitionerFromFhir, practitionerToFhir } from "./practitioner";
import { organizationId } from "./ids";
import type { FhirResource, Practitioner } from "./types";
import organization from "./__fixtures__/firstline/organization.json";
import mission from "./__fixtures__/firstline/mission.json";
import staff from "./__fixtures__/firstline/staff.json";
import incomingPractitioner from "./__fixtures__/firstline/incoming-practitioner.json";
import { buildFixtureOutputs, FIXTURE_CONTEXT, FIXTURE_NOW } from "./scripts/fixtureOutputs";

const ctx = FIXTURE_CONTEXT;

describe("organizationToFhir", () => {
  test("full profile", () => {
    expect(organizationToFhir(organization, ctx)).toEqual({
      resourceType: "Organization",
      id: organizationId(ctx.serverUrl),
      meta: { source: "https://emr.example.org", lastUpdated: "2026-11-30T16:00:00.000Z" },
      active: true,
      type: [
        {
          coding: [
            {
              system: "http://terminology.hl7.org/CodeSystem/organization-type",
              code: "prov",
              display: "Healthcare Provider",
            },
          ],
        },
      ],
      name: "Example Field Clinic",
      alias: ["EFC", "Example Field Clinic e.V."],
      telecom: [
        { system: "phone", value: "+49 30 0000000", use: "work" },
        { system: "email", value: "contact@clinic.example.org", use: "work" },
        { system: "url", value: "https://clinic.example.org", use: "work" },
      ],
      address: [
        {
          use: "work",
          text: "12 Example Street, 10115 Berlin, Germany",
          line: ["12 Example Street", "10115 Berlin", "Germany"],
        },
      ],
    });
  });

  test("empty profile uses the fallback name, else has none", () => {
    expect(organizationToFhir({}, ctx, { fallbackName: "Firstline" }).name).toBe("Firstline");
    const bare = organizationToFhir({ name: null, address: "  " }, ctx);
    expect(bare.name).toBeUndefined();
    expect(bare.address).toBeUndefined();
    expect(bare.telecom).toBeUndefined();
  });

  test("round trip", () => {
    const { value } = organizationFromFhir(organizationToFhir(organization, ctx));
    expect(value).toMatchObject({
      name: organization.name,
      shortName: organization.shortName,
      address: organization.address,
      contactEmail: organization.contactEmail,
      contactPhone: organization.contactPhone,
      website: organization.website,
    });
  });
});

describe("locationToFhir", () => {
  test("mission fixture; private hospitals left out", () => {
    const loc = locationToFhir(mission, ctx);
    expect(loc).toEqual({
      resourceType: "Location",
      id: mission.id,
      meta: { source: "https://emr.example.org", lastUpdated: "2026-12-05T09:30:00.000Z" },
      status: "active",
      mode: "instance",
      managingOrganization: { reference: `Organization/${organizationId(ctx.serverUrl)}` },
      name: "Spring orthopaedic mission",
      alias: ["Example General Hospital"],
      description: "Two-week orthopaedic surgery mission.",
      address: { city: "Amman", country: "Jordan" },
    });
    expect(JSON.stringify(loc)).not.toContain("Partner Ward B");
  });

  test("statuses", () => {
    expect(locationToFhir({ ...mission, status: "completed" }, ctx).status).toBe("inactive");
    expect(locationToFhir({ ...mission, status: "planned" }, ctx).status).toBe("active");
    expect(locationToFhir({ id: mission.id, name: "Bare" }, ctx)).toMatchObject({
      name: "Bare",
      status: "active",
    });
  });

  test("round trip and missing country", () => {
    expect(locationFromFhir(locationToFhir(mission, ctx)).value).toMatchObject({
      name: mission.name,
      country: "Jordan",
      city: "Amman",
      status: "active",
      sourceId: mission.id,
    });
    expect(locationFromFhir({ resourceType: "Location", name: "X" }).warnings).toEqual([
      "Location has no country; a mission needs one.",
    ]);
  });
});

describe("practitioner", () => {
  test("toFhir carries the name only", () => {
    const p = practitionerToFhir(
      { ...staff, email: "omar.nasser@example.org", phone: "+1 555" } as typeof staff,
      ctx,
    );
    expect(p).toEqual({
      resourceType: "Practitioner",
      id: staff.id,
      meta: { source: "https://emr.example.org", lastUpdated: "2026-12-02T07:00:00.000Z" },
      name: [{ use: "official", family: "Nasser", given: ["Omar"] }],
    });
    expect(JSON.stringify(p)).not.toContain('example.org"}'); // no telecom
    expect(p.telecom).toBeUndefined();
  });

  test("fromFhir gives an imported_practitioners row", () => {
    const { value, warnings } = practitionerFromFhir(incomingPractitioner as Practitioner, {
      sourceSystem: "https://ehr.example.net/apis/default/fhir/",
    });
    expect(warnings).toEqual([]);
    expect(value).toEqual({
      sourceSystem: "https://ehr.example.net/apis/default/fhir",
      sourceId: incomingPractitioner.id,
      name: "Dr. Amal Rahman",
      role: "Physician",
      email: "amal.rahman@example.org",
      phone: "+1 555 0100",
      recordCount: 0,
      linkedUserId: null,
    });
  });

  test("fromFhir without id or name", () => {
    const r = practitionerFromFhir(
      { resourceType: "Practitioner", identifier: [{ system: "urn:x", value: "42" }] },
      { sourceSystem: "file" },
    );
    expect(r.value.sourceId).toBe("urn:x|42");
    expect(r.value.name).toBeNull();
    expect(r.warnings.length).toBe(2);
    expect(formatHumanName({ text: " Given Family " })).toBe("Given Family");
    expect(formatHumanName(undefined)).toBeNull();
  });
});

describe("bundle", () => {
  const out = buildFixtureOutputs();

  test("collection Bundle of the fixtures", () => {
    const b = out.bundle;
    expect(b.resourceType).toBe("Bundle");
    expect(b.type).toBe("collection");
    expect(b.timestamp).toBe(FIXTURE_NOW.toISOString());
    expect(b.entry?.map((e) => e.resource?.resourceType)).toEqual([
      "Organization",
      "Location",
      "Practitioner",
      "Patient",
      "Patient",
    ]);
    for (const e of b.entry ?? []) {
      expect(e.fullUrl).toBe(
        `https://emr.example.org/api/fhir/${e.resource!.resourceType}/${e.resource!.id}`,
      );
    }
    // The Location's relative reference resolves inside the Bundle.
    const orgRef = out.location.managingOrganization!.reference!;
    expect(b.entry?.some((e) => e.fullUrl!.endsWith(`/${orgRef}`))).toBe(true);
  });

  test("duplicates and missing ids are refused", () => {
    const opts = { ...ctx, clock: () => FIXTURE_NOW };
    expect(() => buildCollectionBundle([out.patient, out.patient], opts)).toThrow();
    expect(() => buildCollectionBundle([{ resourceType: "Patient" }], opts)).toThrow();
    expect(buildCollectionBundle([], { ...opts, id: "b1" })).toMatchObject({ id: "b1", entry: [] });
  });

  test("read back: Bundle, single resource, NDJSON, auto-detect", () => {
    const resources = out.bundle.entry!.map((e) => e.resource!) as FhirResource[];
    expect(readBundle(out.bundle)).toEqual({ resources, issues: [] });
    expect(readBundle(out.patient)).toEqual({ resources: [out.patient], issues: [] });
    expect(readBundle({ hello: 1 }).issues.length).toBe(1);

    const nd = toNdjson(resources);
    expect(nd.split("\n").filter(Boolean).length).toBe(resources.length);
    expect(readNdjson(nd)).toEqual({ resources, issues: [] });
    expect(readFhirText(nd).resources.length).toBe(resources.length);
    expect(readFhirText("\uFEFF" + JSON.stringify(out.bundle)).resources.length).toBe(
      resources.length,
    );

    const broken = readNdjson(`${JSON.stringify(out.patient)}\n\nnot json\n{"a":1}\n`);
    expect(broken.resources.length).toBe(1);
    expect(broken.issues).toEqual([
      { at: 3, message: "Line is not valid JSON" },
      { at: 4, message: "Line is not a FHIR resource" },
    ]);
    expect(toNdjson([])).toBe("");
  });

  test("nested bundles and empty entries", () => {
    const inner = {
      resourceType: "Bundle",
      type: "collection",
      entry: [{ resource: out.patient }],
    };
    const r = readBundle({
      resourceType: "Bundle",
      type: "batch",
      entry: [{ resource: inner }, {}],
    });
    expect(r.resources).toEqual([out.patient]);
    expect(r.issues).toEqual([{ at: 1, message: "Entry has no resource" }]);
  });

  test("groupByType", () => {
    const groups = groupByType(out.bundle.entry!.map((e) => e.resource!) as FhirResource[]);
    expect([...groups.keys()]).toEqual(["Organization", "Location", "Practitioner", "Patient"]);
    expect(groups.get("Patient")?.length).toBe(2);
  });
});
