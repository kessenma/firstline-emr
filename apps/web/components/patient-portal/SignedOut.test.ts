// apps/web/components/patient-portal/SignedOut.test.ts
//
// The signed-out page offers a way back into the portal only while the portal is still there for
// the patient: after their mission went back to Telegram it says why and points to Telegram only.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { portalText } from "@firstline/shared/patient-portal";
import { SignedOut } from "./SignInScreens";

const html = (portalGone?: boolean) =>
  renderToStaticMarkup(
    React.createElement(SignedOut, {
      language: "English",
      clinic: "Test Clinic",
      reasonText: "Test Clinic no longer uses the portal for your care.",
      botName: "test_bot",
      ...(portalGone === undefined ? {} : { portalGone }),
    }),
  ).replace(/&#x27;/g, "'");

const useNumber = portalText("signIn", "useNumberInstead", "English");

describe("signed-out page", () => {
  test("offers signing in again by default", () => {
    const out = html();
    expect(out).toContain(useNumber);
    expect(out).toContain("/portal/sign-in");
  });

  test("offers no way back in when the portal is gone for the patient", () => {
    const out = html(true);
    expect(out).not.toContain(useNumber);
    expect(out).not.toContain("/portal/sign-in");
    expect(out).toContain("no longer uses the portal");
    expect(out).toContain("t.me/test_bot");
  });
});
