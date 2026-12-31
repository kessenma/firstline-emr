// Statistics count the catalogue's specialties (org-modules F21): doctorSpecialtyCounts.ts.
import { describe, expect, test } from "bun:test";
import { DoctorSpecialties } from "@/data/doctorSpecialty.enum";
import { countSpecialties } from "./doctorSpecialtyCounts";

describe("countSpecialties", () => {
  test("without a list: the eight orthopedic names in their order, as before", () => {
    const counts = countSpecialties([["Spine"], ["Spine", "Foot & Ankle"], null, ["Made up"]]);
    expect(counts.map((c) => c.specialty)).toEqual([...DoctorSpecialties]);
    expect(counts.find((c) => c.specialty === "Spine")!.count).toBe(2);
    expect(counts.find((c) => c.specialty === "Foot & Ankle")!.count).toBe(1);
  });

  test("a telehealth list counts its own names, case and spaces ignored, and nothing orthopedic", () => {
    const names = ["Family medicine", "Psychotherapy", "Psychiatry"];
    const counts = countSpecialties([["Psychotherapy"], [" psychotherapy ", "Spine"], ["Family medicine"]], names);
    expect(counts).toEqual([
      { specialty: "Family medicine", count: 1 },
      { specialty: "Psychotherapy", count: 2 },
      { specialty: "Psychiatry", count: 0 },
    ]);
  });

  test("an empty list (no field in use) counts nothing", () => {
    expect(countSpecialties([["Spine"]], [])).toEqual([]);
  });
});
