// utils/emails/emailStyle.ts
// Type and colour for the emails the server sends (design-system Phase 10, W16).
//
// Sizes come from the shared email roles (@firstline/shared/theme, printType.ts): body 16/24,
// headings the web's section and card titles, nothing under 13 px. The font stack names faces
// people already have (Inter where installed, then the system UI face); no web font is loaded,
// since most mail apps block it. Colours are checked for contrast in emailType.test.ts.
import { EMAIL_FONT_STACK, emailTypeCss, type EmailRoleName } from "@firstline/shared/theme";
import { EmailHtml } from "./escape";

/** Colours used in email bodies. `accent` replaces the old #ff5722 wherever it sat on white. */
export const EMAIL_COLORS = {
  /** Body text on white. */
  text: "#120f0b",
  /** Secondary text on white (hints, the footer). */
  muted: "#666666",
  /** Headings, links, the code and the button on white or the pale code box: 4.5:1 or more. */
  accent: "#c2410c",
  /** The pale box behind the verification code. */
  accentTint: "#fff4ed",
  /** Text on the accent (the button label). */
  onAccent: "#ffffff",
  /** The dark boxes (app download, account details) and the dark welcome email. */
  dark: "#1f1f1f",
  darkPage: "#120f0b",
  /** Text and links on the dark boxes. */
  textOnDark: "#ffffff",
  mutedOnDark: "#cccccc",
  accentOnDark: "#ff5722",
  /** The one warning line (questions, contact the administrator). */
  warning: "#b9343b",
} as const;

/**
 * A `style` attribute value made only from the constants in this file, so the template puts it
 * in as it is (no user text ever reaches it).
 */
export function emailStyle(...parts: string[]): EmailHtml {
  return new EmailHtml(parts.map((p) => p.trim().replace(/;?$/, ";")).join(" "));
}

/** One role's font family, size, line height and weight. */
export const font = (role: EmailRoleName) => emailTypeCss(role);

/** The outer box of every email: the stack, body size and colour, so nothing falls back to Times. */
export function emailBodyStyle(background: string = "#ffffff", color: string = EMAIL_COLORS.text): EmailHtml {
  return emailStyle(font("body"), `color: ${color}`, `background-color: ${background}`, "padding: 20px");
}

export { EMAIL_FONT_STACK };
