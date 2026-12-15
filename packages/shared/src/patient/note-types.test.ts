import { describe, expect, test } from "bun:test";
import { noteTypeLabel } from "./note-types";

describe("noteTypeLabel", () => {
  test("note cards use the type's title, not its id", () => {
    expect(noteTypeLabel("subjective")).toBe("SOAP");
    expect(noteTypeLabel("procedure")).toBe("Procedure");
    expect(noteTypeLabel("blank")).toBe("Brief Note");
    expect(noteTypeLabel("patient_call")).toBe("Patient Call");
  });

  test("unknown or missing types", () => {
    expect(noteTypeLabel("something_new")).toBe("something_new");
    expect(noteTypeLabel(null)).toBe("Note");
    expect(noteTypeLabel("", "Note Type Unavailable")).toBe("Note Type Unavailable");
  });
});
