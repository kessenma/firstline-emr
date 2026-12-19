import { describe, expect, test } from "bun:test";
import { structuredMessagePreview } from "./preview";

const card = JSON.stringify({
  patientId: "7d1e9a52-5b0c-4c1e-9a77-0000000000b1",
  firstName: "Zz Legacy",
  lastName: "Stringphone",
  status: "Pre-Op / Not Cleared",
});

describe("structuredMessagePreview", () => {
  test("patient card shows initials, never the JSON or the full name", () => {
    const preview = structuredMessagePreview("patient-card", card);
    expect(preview).toBe("Shared a patient card: Z.S.");
    expect(preview).not.toContain("{");
    expect(preview).not.toContain("Stringphone");
  });

  test("unreadable or nameless card still gets a readable label", () => {
    expect(structuredMessagePreview("patient-card", "not json")).toBe("Shared a patient card");
    expect(structuredMessagePreview("patient-card", JSON.stringify({ patientId: "x" }))).toBe(
      "Shared a patient card",
    );
    expect(structuredMessagePreview("patient-card", null)).toBe("Shared a patient card");
  });

  test("other JSON message types get fixed labels", () => {
    expect(structuredMessagePreview("lead-request", "{}")).toBe("Care team lead request");
    expect(structuredMessagePreview("call-summary", "{}")).toBe("Call summary");
  });

  test("ordinary messages return null so callers keep their text", () => {
    expect(structuredMessagePreview("text", "hello")).toBeNull();
    expect(structuredMessagePreview(undefined, "hello")).toBeNull();
    expect(structuredMessagePreview("image", "")).toBeNull();
  });
});
