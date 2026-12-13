import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  FIRSTLINE_FHIR_NAMESPACE,
  derivedUuid,
  isUuid,
  organizationId,
  parseReference,
  patientFieldId,
  PATIENT_FIELD,
  reference,
  rxLineId,
} from "./ids";
import { cutText, codePointLength, clean } from "./text";
import { fhirBaseUrl, mrnSystem, normalizeServerUrl } from "./systems";

/** RFC 4122 v5 computed by hand, to pin the library's output. */
function v5Reference(name: string, namespace: string): string {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  const hash = createHash("sha1")
    .update(Buffer.concat([ns, Buffer.from(name, "utf8")]))
    .digest();
  const b = Buffer.from(hash.subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const PATIENT = "0b6f8d2e-6a4c-4c3e-9a51-2f7d1c9e4a10";

describe("ids", () => {
  test("namespace is a fixed uuid", () => {
    expect(isUuid(FIRSTLINE_FHIR_NAMESPACE)).toBe(true);
    expect(FIRSTLINE_FHIR_NAMESPACE).toBe("2683c2d8-151d-4ea2-b4b6-685124015b3d");
  });

  test("derived ids are RFC 4122 v5 and stable", () => {
    const name = `${PATIENT}:primary-diagnosis`;
    expect(derivedUuid(name)).toBe(v5Reference(name, FIRSTLINE_FHIR_NAMESPACE));
    expect(patientFieldId(PATIENT, PATIENT_FIELD.primaryDiagnosis)).toBe(derivedUuid(name));
    expect(patientFieldId(PATIENT.toUpperCase(), "primary-diagnosis")).toBe(derivedUuid(name));
    expect(patientFieldId(PATIENT, "smoking")).not.toBe(patientFieldId(PATIENT, "drinking"));
    expect(derivedUuid(name)[14]).toBe("5");
  });

  test("prescription line ids", () => {
    expect(rxLineId(PATIENT, 0)).toBe(derivedUuid(`${PATIENT}:0`));
    expect(rxLineId(PATIENT, 1)).not.toBe(rxLineId(PATIENT, 0));
    expect(() => rxLineId(PATIENT, -1)).toThrow();
  });

  test("organization id is per server and ignores a trailing slash", () => {
    expect(organizationId("https://emr.example.org/")).toBe(
      organizationId("https://emr.example.org"),
    );
    expect(organizationId("https://a.example.org")).not.toBe(
      organizationId("https://b.example.org"),
    );
  });

  test("references", () => {
    expect(reference("Patient", PATIENT)).toEqual({ reference: `Patient/${PATIENT}` });
    expect(reference("Patient", PATIENT, "Layla")).toEqual({
      reference: `Patient/${PATIENT}`,
      display: "Layla",
    });
    expect(parseReference(`Patient/${PATIENT}`)).toEqual({
      resourceType: "Patient",
      id: PATIENT,
      baseUrl: null,
      version: null,
    });
    expect(
      parseReference({
        reference: "https://ehr.example.net/apis/default/fhir/Patient/9a1-x/_history/3",
      }),
    ).toEqual({
      resourceType: "Patient",
      id: "9a1-x",
      baseUrl: "https://ehr.example.net/apis/default/fhir",
      version: "3",
    });
    expect(parseReference(`urn:uuid:${PATIENT}`)).toEqual({
      resourceType: null,
      id: PATIENT,
      baseUrl: null,
      version: null,
    });
    expect(parseReference("#med1")?.id).toBe("med1");
    expect(parseReference("Patient")).toBeNull();
    expect(parseReference("patient/1")).toBeNull();
    expect(parseReference("ftp://x/Patient/1")).toBeNull();
    expect(parseReference(undefined)).toBeNull();
    expect(parseReference({ display: "only a name" })).toBeNull();
  });
});

describe("systems", () => {
  test("server-based systems", () => {
    expect(normalizeServerUrl(" https://emr.example.org// ")).toBe("https://emr.example.org");
    expect(mrnSystem("https://emr.example.org/")).toBe("https://emr.example.org/ns/mrn");
    expect(fhirBaseUrl("https://emr.example.org/sub/")).toBe(
      "https://emr.example.org/sub/api/fhir",
    );
  });
});

describe("text", () => {
  test("clean", () => {
    expect(clean("  a ")).toBe("a");
    expect(clean("   ")).toBeUndefined();
    expect(clean(null)).toBeUndefined();
  });

  test("short text is untouched", () => {
    expect(cutText("Knee pain", 255)).toEqual({ head: "Knee pain", rest: "" });
  });

  test("cuts at a space near the end and keeps the rest", () => {
    const text = "Closed fracture of the left tibia shaft";
    const { head, rest } = cutText(text, 20);
    expect(head).toBe("Closed fracture of");
    expect(rest).toBe("the left tibia shaft");
    expect(codePointLength(head)).toBeLessThanOrEqual(20);
  });

  test("hard cut when there is no space, and nothing is lost", () => {
    const text = "a".repeat(300);
    const { head, rest } = cutText(text, 255);
    expect(head.length).toBe(255);
    expect(head + rest).toBe(text);
  });

  test("never splits a character", () => {
    const text = "😀".repeat(10);
    const { head, rest } = cutText(text, 3, { wordBoundary: false });
    expect(head).toBe("😀😀😀");
    expect(codePointLength(rest)).toBe(7);
    const arabic = "ألم في الركبة اليسرى بعد السقوط";
    const cut = cutText(arabic, 14);
    expect(cut.head).toBe("ألم في الركبة");
    expect(`${cut.head} ${cut.rest}`).toBe(arabic);
    const hard = cutText(arabic, 12);
    expect(codePointLength(hard.head)).toBe(12);
    expect(hard.head + hard.rest).toBe(arabic);
  });

  test("ellipsis counts inside the limit", () => {
    const { head } = cutText("abcdefghij", 5, { ellipsis: "…", wordBoundary: false });
    expect(head).toBe("abcd…");
    expect(() => cutText("abc", 0)).toThrow();
  });
});
