import { describe, expect, test } from "bun:test";
import { NO_MESSAGES_PREVIEW, threadPreviewText } from "./threadPreview";

const card = JSON.stringify({
  patientId: "7d1e9a52-5b0c-4c1e-9a77-0000000000b1",
  firstName: "Zz Legacy",
  lastName: "Stringphone",
  status: "Pre-Op / Not Cleared",
});

describe("threadPreviewText", () => {
  test("shows a patient card as a short label, not its JSON", () => {
    expect(threadPreviewText([{ type: "patient-card", text: card }])).toBe(
      "Shared a patient card: Z.S.",
    );
  });

  test("labels lead requests and call summaries", () => {
    expect(threadPreviewText([{ type: "lead-request", text: "{}" }])).toBe("Care team lead request");
    expect(threadPreviewText([{ type: "call-summary", text: "{}" }])).toBe("Call summary");
  });

  test("keeps plain text and the empty state", () => {
    expect(threadPreviewText([{ type: "text", text: "See you at 9" }])).toBe("See you at 9");
    expect(threadPreviewText([{ text: "Telegram message without a type" }])).toBe(
      "Telegram message without a type",
    );
    expect(threadPreviewText([])).toBe(NO_MESSAGES_PREVIEW);
    expect(threadPreviewText(undefined)).toBe(NO_MESSAGES_PREVIEW);
  });
});
