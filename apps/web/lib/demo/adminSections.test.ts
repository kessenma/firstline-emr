// apps/web/lib/demo/adminSections.test.ts
//
// The list of admin sections a demo shows without running
// (lib/demo/adminSections.ts) against the policy and the section registry, so
// the screen and the server can't drift apart.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_BLOCKED_MESSAGE } from "@firstline/shared/demo";
import {
  DEMO_BLOCKED_ADMIN_PARTS,
  DEMO_BLOCKED_ADMIN_SECTIONS,
  DEMO_SECTION_NOTE,
  demoBlockedPart,
  demoBlockedSection,
} from "./adminSections";
import { DEMO_RULES, demoDecision } from "./policy";

const webRoot = join(import.meta.dir, "..", "..");
const registry = readFileSync(
  join(webRoot, "components/adminDashboard/sectionRegistry.ts"),
  "utf8",
);
/** Section ids as the registry declares them. */
const registeredIds = [...registry.matchAll(/^\s+id: "([a-z0-9-]+)",$/gm)].map((m) => m[1]);
const rules = new Map(DEMO_RULES.map((rule) => [rule.route, rule]));
const sections = Object.entries(DEMO_BLOCKED_ADMIN_SECTIONS);
const parts = Object.entries(DEMO_BLOCKED_ADMIN_PARTS);
/** Whole sections and parts of sections: the same checks apply to both. */
const entries = [...sections, ...parts];

describe("admin sections a demo shows without running", () => {
  test("the registry was read", () => {
    expect(registeredIds.length).toBeGreaterThanOrEqual(26);
    expect(registeredIds).toContain("new-signups");
  });

  test("every listed section exists in the dashboard", () => {
    expect(sections.length).toBeGreaterThanOrEqual(10);
    expect(sections.map(([id]) => id).filter((id) => !registeredIds.includes(id))).toEqual([]);
  });

  test("every listed part belongs to a section the demo runs, and that section shows it", () => {
    expect(parts.length).toBeGreaterThanOrEqual(2);
    for (const [key] of parts) {
      const [sectionId, part] = key.split("/");
      expect(registeredIds).toContain(sectionId);
      // A part of a section that is blocked whole would never be seen.
      expect(demoBlockedSection(sectionId)).toBeNull();
      expect(part.length).toBeGreaterThan(0);
      expect(demoBlockedPart(key)).not.toBeNull();
    }
    const view = readFileSync(
      join(webRoot, "components/adminDashboard/sections/notifications/AdminNotificationsView.tsx"),
      "utf8",
    );
    // Parts only the phone still has: the iPhone app's Push status tab, which the web's
    // iPhone Push and Telegram bots cards replaced. The phone's screen asks for it instead.
    const phoneOnly = ["notifications/push-monitoring"];
    const phoneView = readFileSync(
      join(webRoot, "../mobile/src/components/admin/sections/notifications/NotificationsView.tsx"),
      "utf8",
    );
    for (const key of phoneOnly) {
      expect(view).not.toContain(`demoBlockedPart("${key}")`);
      expect(phoneView).toContain(`demoAdminPartDescription('${key}')`);
    }
    for (const [key] of parts.filter(([k]) => k.startsWith("notifications/") && !phoneOnly.includes(k))) {
      expect(view).toContain(`demoBlockedPart("${key}")`);
    }
    // Beta features → Anesthesia record: each part is asked for by the card that shows it.
    const anesthesia = join(webRoot, "components/adminDashboard/sections/beta-features/anesthesia");
    const cards = ["AnesthesiaSettingsView.tsx", "DrugListCard.tsx", "TemplatesCard.tsx"]
      .map((file) => readFileSync(join(anesthesia, file), "utf8"))
      .join("\n");
    const betaParts = parts.filter(([k]) => k.startsWith("beta-features/"));
    expect(betaParts.map(([k]) => k).sort()).toEqual([
      "beta-features/clearance-setting",
      "beta-features/drug-list",
      "beta-features/leads-edit-lists",
      "beta-features/templates",
    ]);
    for (const [key] of betaParts) expect(cards).toContain(`demoBlockedPart("${key}")`);
    // Data exchange → Command-line keys: the panel asks before it loads the list.
    const cliKeys = readFileSync(
      join(webRoot, "components/adminDashboard/sections/data-exchange/CliKeysPanel.tsx"),
      "utf8",
    );
    const dataExchangeParts = parts.filter(([k]) => k.startsWith("data-exchange/"));
    expect(dataExchangeParts.map(([k]) => k)).toEqual(["data-exchange/cli-keys"]);
    for (const [key] of dataExchangeParts) expect(cliKeys).toContain(`demoBlockedPart("${key}")`);
    // Modules → the preset choice: the card asks before it draws its buttons.
    const presetCard = readFileSync(
      join(webRoot, "components/adminDashboard/sections/modules/PresetCard.tsx"),
      "utf8",
    );
    const modulesParts = parts.filter(([k]) => k.startsWith("modules/"));
    expect(modulesParts.map(([k]) => k)).toEqual(["modules/preset"]);
    for (const [key] of modulesParts) expect(presetCard).toContain(`demoBlockedPart("${key}")`);
    // Every part is shown by some screen: none is listed for a section nobody wrote the check for.
    expect(parts.filter(([k]) => !/^(notifications|beta-features|data-exchange|modules)\//.test(k))).toEqual([]);
    expect(demoBlockedPart("notifications/nothing")).toBeNull();
  });

  test("every listed section says what it does", () => {
    for (const [id, section] of entries) {
      expect(`${id}: ${section.description.trim().length > 20}`).toBe(`${id}: true`);
      expect(section.description).not.toContain(DEMO_SECTION_NOTE);
    }
  });

  test("every route a section names is one the policy blocks", () => {
    const open: string[] = [];
    for (const [id, section] of entries) {
      for (const route of section.blockedRoutes) {
        const rule = rules.get(route);
        if (!rule) {
          open.push(`${id}: ${route} has no rule`);
          continue;
        }
        // Every kind of request the rule speaks of must be blocked.
        for (const [kind, method] of [
          ["read", "GET"],
          ["write", "POST"],
        ] as const) {
          if (rule[kind] && demoDecision(method, route) !== "block") {
            open.push(`${id}: ${method} ${route} is ${demoDecision(method, route)}`);
          }
        }
      }
    }
    expect(open).toEqual([]);
  });

  test("every listed section has a blocked route, or a server file that withholds it", () => {
    for (const [id, section] of entries) {
      if (section.blockedRoutes.length > 0) continue;
      expect(`${id}: ${section.withheldBy ?? "nothing"}`).not.toBe(`${id}: nothing`);
      const source = readFileSync(join(webRoot, section.withheldBy!), "utf8");
      expect(source).toContain("isDemo()");
    }
  });

  test("sections whose routes are all open are not listed", () => {
    // A section the demo really runs must load: these stay off the list.
    for (const id of [
      "new-signups",
      "existing-users",
      "denied-users",
      "profile-update-requests",
      "notifications",
      "medical-orders",
      "care-team-conflicts",
      "telegram-bot-settings",
      "organization-profile",
      "legal-documents",
      "missions-management",
      "mission-join-requests",
      "statistics",
      "image-storage",
      "clear-test-data",
      "user-feedback",
    ]) {
      expect(`${id}: ${demoBlockedSection(id) === null}`).toBe(`${id}: true`);
      expect(registeredIds).toContain(id);
    }
  });

  test("the note is the server's own wording", () => {
    expect(DEMO_SECTION_NOTE).toBe(DEMO_BLOCKED_MESSAGE);
    expect(demoBlockedSection("toString")).toBeNull();
    expect(demoBlockedSection("server-setup")?.blockedRoutes).toContain(
      "/api/admin/GET/server-setup",
    );
  });

  test("the dashboard reads this list in one place", () => {
    const view = readFileSync(
      join(webRoot, "components/adminDashboard/AdminDashboardView.tsx"),
      "utf8",
    );
    expect(view).toContain("demoBlockedSection(section.id)");
    // Both layouts (tiles and list) go through the same component.
    expect(view.match(/<SectionBody section=\{section\} \/>/g)?.length).toBe(2);
    expect(view).not.toContain("<SectionComponent isDialog={false} />\n      </Card>");
  });
});
