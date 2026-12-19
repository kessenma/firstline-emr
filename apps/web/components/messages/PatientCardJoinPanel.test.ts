import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cardSummaryLines } from "@firstline/shared/patient-share";
import { PatientCardJoinPanel } from "./PatientCardJoinPanel";

const card = {
  patientId: "11111111-1111-4111-8111-111111111111",
  firstName: "Testa",
  lastName: "Patientson",
  status: "Pre-Op / Cleared",
  priority: "Urgent",
  specialties: ["Cardiology"],
  hospital: "Made-up Hospital",
  chiefComplaint: "Made-up complaint",
  diagnosis: "Made-up diagnosis",
};

describe("patient sheet for a user who can't open the chart", () => {
  test("shows the card's own text, the rule's message and a join button", () => {
    const html = renderToStaticMarkup(
      React.createElement(PatientCardJoinPanel, {
        card,
        message: "Join their care team to open the chart.",
        onJoin: () => {},
      }),
    );
    expect(html).toContain("Pre-Op / Cleared · Urgent · Made-up Hospital");
    expect(html).toContain("Specialties: Cardiology");
    expect(html).toContain("Join their care team to open the chart.");
    expect(html).toContain("Join care team");
    // The name is the sheet title's (anonymised); never the full one here.
    expect(html).not.toContain("Testa");
    expect(html).not.toContain("Patientson");
  });

  test("no clinical text, even what the card payload carries", () => {
    const html = renderToStaticMarkup(
      React.createElement(PatientCardJoinPanel, { card, onJoin: () => {} }),
    );
    expect(html).not.toContain("Made-up complaint");
    expect(html).not.toContain("Made-up diagnosis");
  });

  test("without a card it shows the rule's message and the button only", () => {
    const html = renderToStaticMarkup(React.createElement(PatientCardJoinPanel, { onJoin: () => {} }));
    expect(html).toContain("Join this patient&#x27;s care team to see their details.");
    expect(html).toContain("Join care team");
    expect(cardSummaryLines(null)).toEqual([]);
  });
});
