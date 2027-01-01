// The licence modal on Existing Users shows the licences GET /api/admin/get-medical-license
// answers under `licenses` (medicalLicenseAnswer.ts).

import { describe, expect, test } from "bun:test";
import { licensesFromAnswer } from "./medicalLicenseAnswer";

describe("licences from the licence answer", () => {
  test("reads `licenses`, keeping order, types and dates", () => {
    const got = licensesFromAnswer({
      licenses: [
        { specialty: "Spine", signedUrl: "https://files.example.test/a.pdf", uploadedAt: "2026-01-02T03:04:05.000Z", mimeType: "application/pdf" },
        { specialty: "General", signedUrl: "https://files.example.test/b.png", uploadedAt: null, mimeType: "image/png" },
      ],
      userId: "u1",
      userName: "Nora Haddad",
    });
    expect(got).toEqual([
      { specialty: "Spine", signedUrl: "https://files.example.test/a.pdf", uploadedAt: new Date("2026-01-02T03:04:05.000Z"), mimeType: "application/pdf" },
      { specialty: "General", signedUrl: "https://files.example.test/b.png", uploadedAt: undefined, mimeType: "image/png" },
    ]);
  });

  test("leaves out entries without a link, and answers nothing for anything else", () => {
    expect(licensesFromAnswer({ licenses: [{ specialty: "Spine" }] })).toEqual([]);
    expect(licensesFromAnswer({ error: "User has no medical licenses" })).toEqual([]);
    expect(licensesFromAnswer(null)).toEqual([]);
  });
});
