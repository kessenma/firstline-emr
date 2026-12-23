// apps/web/lib/portal/notices/texts.ts
//
// Which words a portal patient gets from the bot (docs/features/patient-portal/README.md → D4,
// D27; contract.md → Texts). Pure: the settings, the language and the clinic name are passed in.
//
// The doorbell: the mission's own choice, else the organization's (D27, R2-Q3 default). A
// boilerplate is the shared text in the patient's language; a custom text is the admin's text in
// that language, or, for a language left empty, the boilerplate it was based on. `{clinic}` is
// the only placeholder (checkNoticeText) and is filled with the organization's name. Nothing
// about the patient or their messages is ever part of it.
//
// Every notice carries one row of buttons: [Open my portal] (`pp:open`), or for an invite on a
// "Patient chooses" mission [Use the portal] [Stay in Telegram] (`pp:ch:…`).
//
// lib/portal/bot/doorbell.ts sends only a NoticeMessage, and only this file makes one.

import {
  checkNoticeText,
  fillNoticeText,
  fillText,
  NOTICE_TEXT_MAX,
  portalText,
  PORTAL_CALLBACKS,
  type BotReply,
  type NoticeBoilerplate,
  type NoticeKind,
  type NoticeTextChoice,
  type NoticeTextProblem,
  type PortalMode,
} from "@firstline/shared/patient-portal";
import { PATIENT_LANGUAGES, type PatientLanguage } from "@firstline/shared/org";

/** One scope's notice text setting: the choice, the boilerplate a custom text started from, its texts. */
export interface NoticeTextSetting {
  choice: NoticeTextChoice;
  basedOn: NoticeBoilerplate | null;
  texts: Partial<Record<PatientLanguage, string>>;
}

/** A mission's setting; `choice: null` follows the organization. */
export interface MissionNoticeTextSetting {
  choice: NoticeTextChoice | null;
  basedOn: NoticeBoilerplate | null;
  texts: Partial<Record<PatientLanguage, string>>;
}

export const BOILERPLATES: readonly NoticeBoilerplate[] = ["plain", "clinic", "care_team"];

/** The setting that applies: the mission's own when it has one, else the organization's. */
export function effectiveNoticeSetting(
  org: NoticeTextSetting,
  mission: MissionNoticeTextSetting | null,
): NoticeTextSetting {
  if (!mission || mission.choice === null) return org;
  return { choice: mission.choice, basedOn: mission.basedOn, texts: mission.texts };
}

/** The boilerplate text, unfilled, in a language. */
export function boilerplateText(which: NoticeBoilerplate, language: PatientLanguage): string {
  return portalText("notices", which, language);
}

/**
 * The doorbell's words before `{clinic}` is filled: the boilerplate picked, or the custom text in
 * this language, or (empty or no longer valid) the boilerplate it was based on.
 */
export function noticeTemplate(
  setting: NoticeTextSetting,
  language: PatientLanguage,
): { template: string; source: "custom" | NoticeBoilerplate } {
  if (setting.choice !== "custom") {
    return { template: boilerplateText(setting.choice, language), source: setting.choice };
  }
  const own = setting.texts[language];
  const checked = own === undefined ? null : checkNoticeText(own);
  if (checked?.ok) return { template: checked.text, source: "custom" };
  const fallback = setting.basedOn ?? "plain";
  return { template: boilerplateText(fallback, language), source: fallback };
}

declare const noticeMessageBrand: unique symbol;

/** A finished bot notice: fixed words and buttons, nothing about the patient. Made only here. */
export type NoticeMessage = {
  readonly text: string;
  readonly buttons: readonly (readonly { readonly text: string; readonly data: string }[])[];
  readonly [noticeMessageBrand]: true;
};

const message = (text: string, buttons: { text: string; data: string }[][]): NoticeMessage =>
  ({ text, buttons }) as unknown as NoticeMessage;

/** [Open my portal] in the patient's language. */
export function openButton(language: PatientLanguage) {
  return { text: portalText("notices", "openButton", language), data: PORTAL_CALLBACKS.open };
}

/** [Use the portal] [Stay in Telegram], one per row so each stays readable on a phone. */
export function choiceButtons(language: PatientLanguage) {
  return [
    [{ text: portalText("bot", "choosePortal", language), data: PORTAL_CALLBACKS.choosePortal }],
    [{ text: portalText("bot", "chooseTelegram", language), data: PORTAL_CALLBACKS.chooseTelegram }],
  ];
}

/** The doorbell as the patient gets it. */
export function doorbellMessage(setting: NoticeTextSetting, language: PatientLanguage, clinic: string): NoticeMessage {
  const { template } = noticeTemplate(setting, language);
  return message(fillNoticeText(template, { clinic }), [[openButton(language)]]);
}

/** The words that open the portal for a patient: the privacy statement per mode. */
export function introText(mode: PortalMode, language: PatientLanguage, clinic: string): string {
  const key = mode === "chooser" ? "chooserInvite" : "portalIntro";
  return fillText(portalText("privacy", key, language), { clinic });
}

/** The buttons under the intro: the choice on a "Patient chooses" mission, else [Open my portal]. */
export function introButtons(mode: PortalMode, language: PatientLanguage): { text: string; data: string }[][] {
  return mode === "chooser" ? choiceButtons(language) : [[openButton(language)]];
}

/** The invite an admin sends to a mission's patients ("Invite this mission's patients"). */
export function inviteMessage(mode: PortalMode, language: PatientLanguage, clinic: string): NoticeMessage {
  return message(introText(mode, language, clinic), introButtons(mode, language));
}

/** The one notice when a patient's replies go back to Telegram. No button: there is nothing to open. */
export function modeChangedMessage(language: PatientLanguage, clinic: string): NoticeMessage {
  return message(fillText(portalText("bot", "modeChanged", language), { clinic }), []);
}

/** The words for one notice of any kind. `mode` is the patient's mode now (invites only). */
export function noticeMessage(input: {
  kind: NoticeKind;
  language: PatientLanguage;
  clinic: string;
  setting: NoticeTextSetting;
  mode: PortalMode;
}): NoticeMessage {
  switch (input.kind) {
    case "doorbell":
      return doorbellMessage(input.setting, input.language, input.clinic);
    case "invite":
      return inviteMessage(input.mode, input.language, input.clinic);
    case "mode_changed":
      return modeChangedMessage(input.language, input.clinic);
  }
}

/** The reply to a portal patient who wrote in Telegram (D7): thanks, where to write, the button. */
export function telegramReply(language: PatientLanguage, clinic: string): BotReply {
  return {
    text: fillText(portalText("privacy", "telegramReply", language), { clinic }),
    callbackButtons: [[openButton(language)]],
  };
}

// ── The editor's save (PUT /api/admin/portal/notice-texts) ─────────────────────────────────

/** A save: the choice (null: a mission follows the organization), its boilerplate, its texts. */
export interface NoticeTextsPatch {
  choice: NoticeTextChoice | null;
  basedOn: NoticeBoilerplate | null;
  /** Every language's own text; a language left out uses the boilerplate. Undefined: unchanged. */
  texts?: Partial<Record<PatientLanguage, string>>;
}

/** The editor's words for a text checkNoticeText refuses (staff texts are English). */
export const NOTICE_TEXT_PROBLEMS: Record<NoticeTextProblem, string> = {
  empty: "Write a text, or leave the language empty to use the boilerplate.",
  too_long: `At most ${NOTICE_TEXT_MAX} characters.`,
  unknown_placeholder: "Only {clinic} may stand in braces.",
  link: "No web addresses (http, www., t.me): the button opens the portal.",
  placeholder_only_line: "{clinic} can't stand alone on a line.",
};

const CHOICES: readonly string[] = ["plain", "clinic", "care_team", "custom"];

/** Reads a save from the request body. `scope` is "org" or a mission id. */
export function parseNoticeTextsInput(
  body: unknown,
  scope: "org" | "mission",
): { ok: true; patch: NoticeTextsPatch } | { ok: false; errors: Record<string, string> } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, errors: { body: "Send the notice text as a JSON object." } };
  }
  const obj = body as Record<string, unknown>;
  const errors: Record<string, string> = {};

  let choice: NoticeTextChoice | null = null;
  if (obj.choice === null && scope === "mission") choice = null;
  else if (typeof obj.choice === "string" && CHOICES.includes(obj.choice)) choice = obj.choice as NoticeTextChoice;
  else errors.choice = "Pick one of the texts.";

  let basedOn: NoticeBoilerplate | null = null;
  if (obj.basedOn !== undefined && obj.basedOn !== null) {
    if (typeof obj.basedOn === "string" && (BOILERPLATES as readonly string[]).includes(obj.basedOn)) {
      basedOn = obj.basedOn as NoticeBoilerplate;
    } else errors.basedOn = "Not one of the boilerplates.";
  }
  if (choice === "custom" && basedOn === null && !errors.basedOn) basedOn = "plain";

  let texts: Partial<Record<PatientLanguage, string>> | undefined;
  if (obj.texts !== undefined) {
    if (!obj.texts || typeof obj.texts !== "object" || Array.isArray(obj.texts)) {
      errors.texts = "Send the texts as an object by language.";
    } else {
      texts = {};
      for (const [language, value] of Object.entries(obj.texts as Record<string, unknown>)) {
        if (!(PATIENT_LANGUAGES as readonly string[]).includes(language)) {
          errors[`texts.${language}`] = "Not a patient language.";
          continue;
        }
        if (value === null || (typeof value === "string" && value.trim() === "")) continue;
        const checked = checkNoticeText(value);
        if (checked.ok) texts[language as PatientLanguage] = checked.text;
        else errors[`texts.${language}`] = NOTICE_TEXT_PROBLEMS[checked.problem];
      }
    }
  }
  if (choice === "custom" && texts !== undefined && Object.keys(texts).length === 0 && !Object.keys(errors).some((k) => k.startsWith("texts"))) {
    errors.texts = "Write your text in at least one language, or pick one of the boilerplates.";
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, patch: { choice, basedOn, texts } };
}
