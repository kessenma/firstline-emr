// apps/web/components/patient-chart/telegram-messages/PortalChannelBadge.test.ts
//
// The chart's portal pieces render what README → Staff says, for each channel: the badge and
// its "How this works" link, the composer hint (portal only) and the "notices can't reach"
// banner (portal patients whose notices were refused only).
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { portalDocsUrl } from "@firstline/shared/patient-portal";
import {
  NOTICES_BLOCKED_TEXT,
  NoticesBlockedBanner,
  PORTAL_COMPOSER_HINT,
  PortalChannelBadge,
  PortalComposerHint,
  type PatientChannelView,
} from "./PortalChannelBadge";

const view = (patch: Partial<PatientChannelView>): PatientChannelView => ({
  channel: "telegram",
  mode: "telegram",
  doorbell: null,
  portalLastSeenAt: null,
  sentOnTelegram: [],
  ...patch,
});
const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/&#x27;/g, "'");

describe("badge", () => {
  test("Portal for a portal patient, with the staff page link", () => {
    const out = html(React.createElement(PortalChannelBadge, { view: view({ channel: "portal", mode: "portal" }) }));
    expect(out).toContain(" Portal</span>");
    expect(out).not.toContain(" Telegram</span>");
    expect(out).toContain(`href="${portalDocsUrl("staffPage")}"`);
    expect(out).toContain("How this works");
  });

  test("Telegram for a Telegram patient (also a chooser patient who picked Telegram)", () => {
    for (const mode of ["telegram", "chooser"] as const) {
      const out = html(React.createElement(PortalChannelBadge, { view: view({ mode }) }));
      expect(out).toContain(" Telegram</span>");
      expect(out).not.toContain(" Portal</span>");
    }
  });

  test("nothing while loading or for a patient without a Telegram chat", () => {
    expect(html(React.createElement(PortalChannelBadge, { view: null }))).toBe("");
    expect(html(React.createElement(PortalChannelBadge, { view: view({ channel: "none" }) }))).toBe("");
  });
});

test("composer hint: portal patients only", () => {
  expect(html(React.createElement(PortalComposerHint, { view: view({ channel: "portal" }) }))).toContain(
    PORTAL_COMPOSER_HINT,
  );
  expect(html(React.createElement(PortalComposerHint, { view: view({}) }))).toBe("");
  expect(html(React.createElement(PortalComposerHint, { view: null }))).toBe("");
});

test("notices banner: portal patients whose notices were refused only", () => {
  expect(
    html(React.createElement(NoticesBlockedBanner, { view: view({ channel: "portal", doorbell: "blocked" }) })),
  ).toContain(NOTICES_BLOCKED_TEXT);
  expect(html(React.createElement(NoticesBlockedBanner, { view: view({ channel: "portal", doorbell: "ok" }) }))).toBe("");
  expect(html(React.createElement(NoticesBlockedBanner, { view: view({ channel: "telegram", doorbell: "blocked" }) }))).toBe(
    "",
  );
});

test("staff texts follow the privacy wording rules", () => {
  const words = `${PORTAL_COMPOSER_HINT} ${NOTICES_BLOCKED_TEXT}`.toLowerCase();
  for (const banned of ["hack", "unsafe", "insecure", "secure", "encrypt", "complian"]) {
    expect(words).not.toContain(banned);
  }
});
