import { describe, expect, test } from "bun:test";
import { joinPromptFor } from "./joinPrompt";

const ID = "11111111-1111-4111-8111-111111111111";

describe("chart page join prompt", () => {
  test("a chart the server refused joins the patient from the URL", () => {
    // No chart is loaded after a 403, so the loaded id is empty.
    const props = joinPromptFor({
      refused: { patientId: ID, message: "Join their care team.", patientName: "T.P." },
      loadedPatientId: "",
      loadedPatient: null,
      ruleMessage: null,
    });
    expect(props).toEqual({ patientId: ID, patientName: "T.P.", message: "Join their care team." });
  });

  test("a loaded chart the screen's rule refused uses the loaded patient", () => {
    const props = joinPromptFor({
      refused: null,
      loadedPatientId: ID,
      loadedPatient: { firstName: "Testa", lastName: "Patientson" },
      ruleMessage: "Not your specialty.",
    });
    expect(props.patientId).toBe(ID);
    expect(props.message).toBe("Not your specialty.");
    expect(props.patientName).toBeString();
    expect(props.patientName).not.toContain("Testa");
  });
});
