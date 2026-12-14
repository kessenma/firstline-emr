import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { UndoBanner } from "./UndoBanner";

describe("UndoBanner (Q95, Q108)", () => {
  test("shows the text with Dismiss and Undo, and the test id", () => {
    const html = renderToStaticMarkup(
      React.createElement(UndoBanner, {
        text: "Temperature of 14 Dec removed. You can undo this until 10:20.",
        onUndo: () => {},
        onDismiss: () => {},
        testId: "reading-undo",
      }),
    );
    expect(html).toContain("Temperature of 14 Dec removed. You can undo this until 10:20.");
    expect(html).toContain('data-testid="reading-undo"');
    expect(html).toContain('role="status"');
    expect(html).toContain(">Dismiss<");
    expect(html).toContain(">Undo<");
  });

  test("Undo is disabled while busy", () => {
    const html = renderToStaticMarkup(
      React.createElement(UndoBanner, { text: "x", onUndo: () => {}, onDismiss: () => {}, busy: true }),
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Undo</);
  });
});
