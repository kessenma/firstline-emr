// apps/web/components/anesthesia-settings/MissionAnesthesiaSettingsView.test.ts
//
// Every state of a mission's Anesthesia settings page, drawn without a browser: who can change
// the settings and who only reads, a mission with no settings of its own, saving, a refused
// save, a failed load, and the team with its leads and levels. The page offers a control only
// where the server said the caller may use it (`canEdit`).
//
// The states that have no page at all (an outsider, a lead of another mission, the Beta feature
// off) are held on the server: lib/anesthesia/round2.db.test.ts, "the Anesthesia settings page".
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  READ_ONLY_COMPLETED,
  READ_ONLY_MEMBER,
  SAVE_FAILED,
  SAVE_REFUSED_KEPT,
  SETTINGS_ARE_DEFAULTS,
  adminHeldLines,
  missionAnesthesiaDefaults,
  readSettingsDraft,
  settingsDraftOf,
  type MissionAnesthesiaSettings,
  type MissionAnesthesiaSettingsResponse,
  type MissionTeamResponse,
} from "@firstline/shared/anesthesia";
import { MISSION_ROLE_LABELS } from "@firstline/shared/my-cases";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { AnesthesiaSettingsLink } from "./AnesthesiaSettingsLink";
import {
  MissionAnesthesiaSettingsView,
  type Load,
  type MissionAnesthesiaSettingsViewProps,
  type SaveState,
  type SettingsForm,
} from "./MissionAnesthesiaSettingsView";

const MISSION = { id: "a7c43f81-496d-5c26-ae53-97faf1ac3d5d", name: "Made-up mission", completed: false };
const defaults = missionAnesthesiaDefaults();
const noop = () => undefined;

function response(over: { canEdit: boolean; stored?: Partial<MissionAnesthesiaSettings> }): MissionAnesthesiaSettingsResponse {
  const settings = { ...defaults, ...(over.stored ?? {}) };
  return {
    settings,
    row: over.stored
      ? {
          ...settings,
          id: "5b0f4a52-0b3f-4c0e-9c55-0f7d2f6f2a11",
          missionId: MISSION.id,
          scopeKey: MISSION.id,
          updatedById: "0d5e0a6e-7a5c-4a39-8f0e-3f3b8a1c2d44",
          updatedByName: "Made-up Lead",
          updatedAt: "2027-01-02T10:05:00.000Z",
          createdAt: "2027-01-01T08:00:00.000Z",
        }
      : null,
    canEdit: over.canEdit,
  };
}

function form(r: MissionAnesthesiaSettingsResponse, change: Partial<SettingsForm["draft"]> = {}): Load<SettingsForm> {
  const draft = { ...settingsDraftOf(r.settings), ...change };
  const read = readSettingsDraft(draft, r.settings);
  return { phase: "ready", value: { response: r, draft, confirmList: false, canSave: read.ok ? read.changed : true } };
}

const TEAM: MissionTeamResponse = {
  team: [
    { id: "1", name: "Made-up Lead", image: null, specialties: ["Anesthesia"], level: "Anesthesiologist", markers: ["anesthesia_lead"] },
    { id: "2", name: "Made-up Nurse", image: null, specialties: ["Anesthesia"], level: "Nurse anesthetist, in training", markers: [] },
    { id: "3", name: "Made-up Surgeon", image: null, specialties: ["Spine"], level: "Not stated", markers: ["surgical_lead"] },
  ],
  localStaff: [{ name: "Made-up Local", role: "Recovery nurse" }],
};

function render(over: Partial<MissionAnesthesiaSettingsViewProps>): string {
  const props: MissionAnesthesiaSettingsViewProps = {
    mission: MISSION,
    organization: "Made-up clinic",
    isAdmin: false,
    settings: form(response({ canEdit: true })),
    save: { phase: "idle" } as SaveState,
    locked: false,
    team: { phase: "ready", value: TEAM },
    held: { phase: "ready", value: adminHeldLines({ drugs: [], templates: [], limitTableId: null, clearanceRule: "triage" }) },
    newPlace: "",
    placeError: null,
    formatWhen: (iso) => iso.slice(0, 16).replace("T", " "),
    on: { change: noop, togglePlace: noop, removePlace: noop, typePlace: noop, addPlace: noop, confirmList: noop, save: noop, retry: noop },
    ...over,
  };
  return renderToStaticMarkup(React.createElement(MissionAnesthesiaSettingsView, props));
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
/** The switches of the settings block, as drawn: [checked, disabled] each. */
const switches = (html: string) => [...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map((m) => ({ on: /aria-checked="true"/.test(m[0]), disabled: /\sdisabled=""/.test(m[0]) }));
const hasSave = (html: string) => /data-save="true"/.test(html);

describe("the page, state by state", () => {
  test("every state carries the title, the mission and the exact Beta words", () => {
    const html = render({});
    expect(html).toContain("<h1");
    expect(text(html)).toContain("Anesthesia settings");
    expect(text(html)).toContain("Made-up mission");
    expect(text(html)).toContain("Built from research. Not yet reviewed by an anesthesiologist.");
    expect((html.match(/<h1/g) ?? []).length).toBe(1);
  });

  test("the lead (or an admin) can change: live switches, the field, the places and Save; Save waits for a change", () => {
    const html = render({ settings: form(response({ canEdit: true })) });
    expect(html).toContain('data-can-edit="yes"');
    expect(switches(html).every((s) => !s.disabled)).toBe(true);
    expect(hasSave(html)).toBe(true);
    // Nothing changed yet: Save is there and waits.
    expect(/<button[^>]*data-save="true"[^>]*disabled=""|<button[^>]*disabled=""[^>]*data-save="true"/.test(html)).toBe(true);
    expect(html).toContain('id="setting-new-place"');
    expect(html).not.toContain("data-read-only");
    const changed = render({ settings: form(response({ canEdit: true }), { dripFigure: true }) });
    expect(/<button[^>]*data-save="true"[^>]*disabled=""|<button[^>]*disabled=""[^>]*data-save="true"/.test(changed)).toBe(false);
  });

  test("a member who is not the lead reads: every control is off, there is no Save and no way to add a place, and it says why", () => {
    const html = render({ settings: form(response({ canEdit: false, stored: { recoveryRoundMinutes: 20 } })) });
    expect(html).toContain('data-can-edit="no"');
    expect(switches(html).length).toBeGreaterThan(2);
    expect(switches(html).every((s) => s.disabled)).toBe(true);
    expect(hasSave(html)).toBe(false);
    expect(html).not.toContain('id="setting-new-place"');
    expect(html).toContain("readOnly");
    expect(text(html)).toContain(READ_ONLY_MEMBER);
    expect(text(html)).toContain("Last changed by Made-up Lead, 2027-01-02 10:05.");
  });

  test("a completed mission: its lead reads, and the page says the mission is completed", () => {
    const html = render({ mission: { ...MISSION, completed: true }, settings: form(response({ canEdit: false })) });
    expect(text(html)).toContain(READ_ONLY_COMPLETED);
    expect(text(html)).not.toContain(READ_ONLY_MEMBER);
    expect(hasSave(html)).toBe(false);
  });

  test("an admin sees the same page, with a link to where the organization's lists are set", () => {
    const admin = render({ isAdmin: true });
    expect(admin).toContain('href="/admin?section=beta-features"');
    expect(render({ isAdmin: false })).not.toContain('href="/admin');
  });

  test("no row yet: the defaults are shown, each marked Default, and the page says nobody has changed them", () => {
    const html = render({ settings: form(response({ canEdit: true })) });
    expect(text(html)).toContain(SETTINGS_ARE_DEFAULTS);
    expect((html.match(/data-default-mark="true"[^>]*>Default</g) ?? []).length).toBe(3);
    expect(text(html)).toContain("Draft, not yet checked by a clinician");
    expect(html).toContain('value="15"');
    expect(switches(html).slice(0, 2).map((s) => s.on)).toEqual([false, true]);
    expect(html).not.toContain("data-last-changed");
  });

  test("a mission with its own values says what the default would be", () => {
    const own = response({ canEdit: true, stored: { dripFigure: true, recoveryRoundMinutes: 30, destinations: [{ key: "ward", label: "Ward" }] } });
    const html = render({ settings: form(own) });
    expect(text(html)).not.toContain(SETTINGS_ARE_DEFAULTS);
    expect(text(html)).toContain("Default: off");
    expect(text(html)).toContain("Default: 15 minutes");
    expect(html).not.toContain("data-draft-note");
  });

  test("the Default mark follows what the form shows, before anything is saved", () => {
    // Nothing stored; the person has switched the drip figure on and typed 20 minutes.
    const html = render({ settings: form(response({ canEdit: true }), { dripFigure: true, recoveryRoundMinutes: "20" }) });
    expect(text(html)).toContain("Default: off");
    expect(text(html)).toContain("Default: 15 minutes");
    // The third setting is untouched and still reads as the default.
    expect((html.match(/data-default-mark="true"[^>]*>Default</g) ?? []).length).toBe(1);
    // A stored value put back to the built-in one reads as the default again.
    const back = render({ settings: form(response({ canEdit: true, stored: { dripFigure: true } }), { dripFigure: false }) });
    expect((back.match(/data-default-mark="true"[^>]*>Default</g) ?? []).length).toBe(3);
  });

  test("saving: the controls wait and the page says so", () => {
    const html = render({ settings: form(response({ canEdit: true }), { dripFigure: true }), save: { phase: "saving" } });
    expect(html).toContain('data-save-state="saving"');
    expect(text(html)).toContain("Saving...");
    expect(switches(html).every((s) => s.disabled)).toBe(true);
  });

  test("a refused save: the form turns read-only and keeps what was set", () => {
    const html = render({
      settings: form(response({ canEdit: true }), { dripFigure: true, recoveryRoundMinutes: "25" }),
      save: { phase: "refused", message: `Only an admin or this mission's head of anesthesia can change these. ${SAVE_REFUSED_KEPT}` },
      locked: true,
    });
    expect(html).toContain('data-save-problem="refused"');
    expect(text(html)).toContain(SAVE_REFUSED_KEPT);
    expect(hasSave(html)).toBe(false);
    expect(switches(html).every((s) => s.disabled)).toBe(true);
    // What the person set is still there.
    expect(html).toContain('value="25"');
    expect(switches(html)[0].on).toBe(true);
  });

  test("a save that got no answer: nothing is lost and Save is still there", () => {
    const html = render({ settings: form(response({ canEdit: true }), { recoveryRoundMinutes: "25" }), save: { phase: "failed", message: SAVE_FAILED } });
    expect(html).toContain('data-save-problem="failed"');
    expect(text(html)).toContain(SAVE_FAILED);
    expect(hasSave(html)).toBe(true);
    expect(html).toContain('value="25"');
  });

  test("what cannot be sent is said beside the form", () => {
    const html = render({ save: { phase: "invalid", errors: ["Minutes between rounds is a whole number from 5 to 120."] } });
    expect(text(html)).toContain("Minutes between rounds is a whole number from 5 to 120.");
  });

  test("loading, and a load that failed with a way to try again", () => {
    const loading = render({ settings: { phase: "loading" }, team: { phase: "loading" }, held: { phase: "loading" } });
    expect(loading).toContain("data-loading");
    expect(loading).toContain('aria-busy="true"');
    const failed = render({ settings: { phase: "failed" }, team: { phase: "failed" }, held: { phase: "failed" } });
    expect(text(failed)).toContain("Could not load the settings. Check the connection and try again.");
    expect(text(failed)).toContain("Try again");
    expect(text(failed)).toContain("Could not load the team.");
    expect(hasSave(failed)).toBe(false);
  });
});

describe("the team", () => {
  test("each person: the name, the specialties and one line for the level; the lead carries the label", () => {
    const html = render({});
    const words = text(html);
    expect(words).toContain("Team on this mission");
    expect(words).toContain("3 people, 1 local staff");
    expect(words).toContain(`Made-up Lead ${MISSION_ROLE_LABELS.anesthesia_lead.label}`);
    // The surgical lead's label shows too, read from the same file; it is a label and nothing more.
    expect(words).toContain(`Made-up Surgeon ${MISSION_ROLE_LABELS.surgical_lead.label}`);
    expect(words).not.toContain(`Made-up Nurse ${MISSION_ROLE_LABELS.anesthesia_lead.label}`);
    expect(words).toContain("Level: Nurse anesthetist, in training");
    expect(words).toContain("Level: Not stated");
    expect(words).toContain("Made-up Local Recovery nurse");
    expect((html.match(/data-lead-label/g) ?? []).length).toBe(2);
    expect(words).toContain("A level is what is stated on the account. It is a label");
  });

  test("an organization that keeps no missions has no team block to open", () => {
    const html = render({ mission: { id: null, name: "Organization", completed: false }, team: { phase: "ready", value: { team: [], localStaff: [] } } });
    expect(text(html)).toContain("An organization that keeps no missions has no mission team to show.");
    expect(text(html)).toContain("Settings for this organization");
    expect(text(html)).not.toContain("Settings for this mission");
    expect(html).toContain('href="/theatre-list?mission=org"');
  });
});

describe("what an admin holds", () => {
  test("is shown read-only, with who to ask", () => {
    const html = render({});
    const words = text(html);
    expect(words).toContain("Set for the whole organization");
    expect(words).toContain("Ask an admin of Made-up clinic to change these.");
    expect(words).toContain("None picked. The local anesthetic check is off.");
    const block = html.slice(html.indexOf('data-block="held"'), html.indexOf('data-block="drugs"'));
    expect(block).not.toMatch(/<input|role="switch"/);
  });
});

describe("the link from another screen", () => {
  const link = (features: string[], props: { show: boolean; iconOnly?: boolean }) =>
    renderToStaticMarkup(
      React.createElement(
        OrgProvider,
        { profile: { ...DEFAULT_ORG_PROFILE, betaFeatures: features } },
        React.createElement(AnesthesiaSettingsLink, { missionId: MISSION.id, missionName: "Made-up mission", ...props }),
      ),
    );

  test("goes to the mission's page; nothing is drawn with the Beta feature off or when the screen does not offer it", () => {
    expect(link(["anesthesia_record"], { show: true })).toContain(`href="/anesthesia-settings/${MISSION.id}"`);
    expect(link([], { show: true })).toBe("");
    expect(link(["anesthesia_record"], { show: false })).toBe("");
  });

  test("as an icon it still has a name a screen reader says", () => {
    expect(link(["anesthesia_record"], { show: true, iconOnly: true })).toContain('aria-label="Anesthesia settings for Made-up mission"');
  });
});

describe("the words of this folder", () => {
  const FOLDERS = [import.meta.dir, join(import.meta.dir, "../../lib/anesthesia-settings"), join(import.meta.dir, "../../app/anesthesia-settings/[missionId]"), join(import.meta.dir, "../../app/api/anesthesia-settings/team")];
  const files = FOLDERS.flatMap((dir) => readdirSync(dir).filter((name) => /\.tsx?$/.test(name) && !name.includes(".test.")).map((name) => join(dir, name)));

  test("a lead is never a kind of account, and a level never says anyone was checked", () => {
    expect(files.length).toBeGreaterThan(6);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect({ file, bad: source.match(/user type|account type|licen[sc]ed|verified|certified|qualified to/i)?.[0] ?? null }).toEqual({ file, bad: null });
    }
  });

  test("the page as drawn says none of them either", () => {
    expect(text(render({ isAdmin: true }))).not.toMatch(/user type|account type|licen[sc]ed|verified|certified|qualified to/i);
  });
});
