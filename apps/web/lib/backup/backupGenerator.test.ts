import { describe, expect, test } from "bun:test";
import { convertRowToSnakeCase } from "./backupGenerator";

describe("convertRowToSnakeCase", () => {
  test("rows from a raw SELECT * (snake_case keys) keep every mapped column", () => {
    const out = convertRowToSnakeCase(
      {
        id: "p1",
        first_name: "Rania",
        current_meds: "Metformin",
        prev_meds: null,
        mrn: 12,
        created_at: "2026-12-01 10:00:00+00",
        has_submitted_info: true,
        not_a_column: "x",
      },
      "patients",
    )!;
    expect(out.first_name).toBe("Rania");
    expect(out.current_meds).toBe("Metformin");
    expect(out.prev_meds).toBeNull();
    expect(out.mrn).toBe(12);
    expect(out.created_at).toBe("2026-12-01 10:00:00+00");
    expect(out.has_submitted_info).toBe(1);
    expect(out).not.toHaveProperty("not_a_column");
  });

  test("rows from a Drizzle select (camelCase keys) still work", () => {
    const out = convertRowToSnakeCase(
      { id: "p1", firstName: "Rania", currentMeds: "Metformin", createdAt: new Date("2026-12-01T10:00:00Z") },
      "patients",
    )!;
    expect(out).toEqual({
      id: "p1",
      first_name: "Rania",
      current_meds: "Metformin",
      created_at: "2026-12-01T10:00:00.000Z",
    });
  });

  test("list items keep their code, status and author", () => {
    const out = convertRowToSnakeCase(
      {
        id: "i1",
        patient_id: "p1",
        kind: "allergy",
        text: "No known allergies",
        code_system: "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips",
        code: "no-known-allergies",
        status: "active",
        source: "legacy_text",
        recorded_by_id: null,
      },
      "patient_list_items",
    )!;
    expect(out.patient_id).toBe("p1");
    expect(out.code_system).toBe("http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips");
    expect(out.code).toBe("no-known-allergies");
    expect(out.recorded_by_id).toBeNull();
  });

  test("the admin sign-in signing key keeps its encrypted columns", () => {
    const row = {
      id: "id-token-rs256",
      encrypted_private_key: "made-up sealed text",
      iv: "made-up iv",
      tag: "made-up tag",
      created_at: "2026-12-01 10:00:00+00",
    };
    expect(convertRowToSnakeCase(row, "oidc_signing_keys")).toEqual(row);
  });

  test("unknown tables are skipped", () => {
    expect(convertRowToSnakeCase({ id: "x" }, "code_concepts")).toBeNull();
  });
});
