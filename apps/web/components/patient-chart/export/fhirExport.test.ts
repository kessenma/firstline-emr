import { describe, expect, test } from "bun:test";
import { fhirErrorMessage, fhirFallbackName, fileNameFromDisposition } from "./fhirExport";

describe("fileNameFromDisposition", () => {
  const fb = "fallback.json";

  test("reads quoted, bare and RFC 5987 names", () => {
    expect(fileNameFromDisposition('attachment; filename="patient-12.fhir.json"', fb)).toBe("patient-12.fhir.json");
    expect(fileNameFromDisposition("attachment; filename=patient-12.json", fb)).toBe("patient-12.json");
    expect(fileNameFromDisposition("attachment; filename*=UTF-8''r%C3%A9sum%C3%A9.json", fb)).toBe("résumé.json");
  });

  test("prefers filename* over filename", () => {
    expect(
      fileNameFromDisposition("attachment; filename=\"plain.json\"; filename*=UTF-8''fancy.json", fb),
    ).toBe("fancy.json");
  });

  test("never returns a path or an empty name", () => {
    expect(fileNameFromDisposition('attachment; filename="../../etc/passwd"', fb)).toBe("passwd");
    expect(fileNameFromDisposition('attachment; filename="a\\\\b.json"', fb)).toBe("b.json");
    expect(fileNameFromDisposition('attachment; filename=""', fb)).toBe(fb);
    expect(fileNameFromDisposition(null, fb)).toBe(fb);
    expect(fileNameFromDisposition("attachment", fb)).toBe(fb);
  });
});

describe("fallbacks", () => {
  test("fallback name carries the id and the date, not the patient's name", () => {
    expect(fhirFallbackName("abc", new Date("2026-12-13T08:00:00Z"))).toBe("patient-abc-2026-12-13.fhir.json");
  });

  test("error words", () => {
    expect(fhirErrorMessage(403)).toContain("access");
    expect(fhirErrorMessage(500)).toContain("Try again");
  });
});
