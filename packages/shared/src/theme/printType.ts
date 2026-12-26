// Type for paper and email (design-system plan Phase 10, W16; Q13, Q19).
//
// Print: sizes and line heights in points, the unit paper is measured in, so a role means the
// same on every printer (CSS px on paper are 0.75 pt: the old 9 px body was 6.75 pt). Inter,
// the screen's face, embedded by the browser's own print (react-to-print). Nothing is drawn
// under PRINT_MIN_PT. Printouts carry the organization's logo and name only, black text on
// white, no brand fills (Q19).
//
// Email: pixels, sizes taken from the web roles (typeRoles), and a font stack of faces people
// already have. No web font is loaded in an email: most mail apps block or strip it.
//
// Kept apart from typography.ts so the phone fonts phase, which edits that file, merges cleanly.

import { fontFeatureTokens, typeRoles, webFontStack, type FontWeight } from './typography';

/** The smallest size anything on paper may have, in points (Q13). */
export const PRINT_MIN_PT = 7;

/** One print role: points for size and line height. */
export interface PrintSpec {
  fontSize: number;
  lineHeight: number;
  fontWeight: FontWeight;
  use: string;
}

/**
 * The print scale (pt). Few steps, as on a paper form: a title, section headings, running
 * text (a dense variant for forms that must fit one sheet), small labels and page furniture.
 * Weights are the default for the role; a document may set its own (a bold value in body text).
 */
export const printRoles = {
  title: { fontSize: 14, lineHeight: 17, fontWeight: 700, use: 'document title, one per sheet' },
  section: { fontSize: 11, lineHeight: 14, fontWeight: 600, use: 'section headings, the patient line' },
  body: { fontSize: 10, lineHeight: 13, fontWeight: 400, use: 'running text, rows, notes (chart PDF)' },
  bodyDense: {
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: 400,
    use: 'forms that must fit one sheet: anesthesia record facts and grid cells',
  },
  label: {
    fontSize: 8,
    lineHeight: 10,
    fontWeight: 600,
    use: 'box titles, row labels, column times, meta lines (date, prescriber)',
  },
  fine: { fontSize: 7, lineHeight: 9, fontWeight: 400, use: 'page furniture only (printed at, footers)' },
} as const satisfies Record<string, PrintSpec>;

export type PrintRoleName = keyof typeof printRoles;

/**
 * Paper colours (Q19): black text on white, grey only for labels and rules, no brand fills.
 * The anesthesia sheet draws with the same three greys.
 */
export const printPaper = {
  background: '#ffffff',
  text: '#111111',
  muted: '#555555',
  rule: '#999999',
} as const;

/** CSS pixels for a size in points (CSS: 96 px = 72 pt = 1 in). */
export function ptToPx(pt: number): number {
  return (pt * 96) / 72;
}

/** A print role as inline style values (React `style`, or any CSS-in-JS object). */
export interface PrintRoleStyle {
  fontSize: string;
  lineHeight: string;
  fontWeight: FontWeight;
}

export function printRoleStyle(role: PrintRoleName): PrintRoleStyle {
  const r = printRoles[role];
  return { fontSize: `${r.fontSize}pt`, lineHeight: `${r.lineHeight}pt`, fontWeight: r.fontWeight };
}

/** `bodyDense` -> `print-body-dense`: the class an HTML document marks text with for paper. */
export function printRoleClass(role: PrintRoleName): string {
  return `print-${role.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/**
 * How far a sheet whose smallest text is `smallestPt` may be drawn smaller (CSS zoom) and
 * still keep every letter at PRINT_MIN_PT or above. 1 = not at all.
 */
export function smallestScaleFor(smallestPt: number): number {
  if (!(smallestPt > PRINT_MIN_PT)) return 1;
  return Math.ceil((PRINT_MIN_PT / smallestPt) * 1000) / 1000;
}

/**
 * The print section of apps/web/styles/print.generated.css: one class per role that sets size
 * and line height in points under `@media print`, so a document shown on screen keeps its
 * screen sizes and gets the paper sizes when printed. Unlayered on purpose: it must beat the
 * Tailwind size utilities (layered) on the same element. Weight stays with the markup.
 */
export function webPrintCss(): string {
  const lines = [
    '/* AUTO-GENERATED from @firstline/shared/theme — do not edit manually */',
    '/* Source: packages/shared/src/theme/printType.ts (printRoles, pt; nothing under 7 pt) */',
    '/* Run: pnpm --filter @firstline/shared generate:css */',
    '',
    '/* Print roles: text marked print-<role> takes these sizes on paper only. Not in a layer,',
    '   so they win over the Tailwind text sizes on the same element. */',
    '@media print {',
  ];
  for (const role of Object.keys(printRoles) as PrintRoleName[]) {
    const r = printRoles[role];
    lines.push(`  .${printRoleClass(role)} {`, `    font-size: ${r.fontSize}pt;`, `    line-height: ${r.lineHeight}pt;`, '  }');
  }
  lines.push(
    '  /* The sheet itself: white paper and near-black text, whatever the screen theme (Q19). */',
    '  .print-paper {',
    `    background-color: ${printPaper.background};`,
    `    color: ${printPaper.text};`,
    '  }',
  );
  lines.push('}', '');
  lines.push(
    '/* The UI face in a print frame. react-to-print copies only the printed element, not <html>,',
    '   and --font-sans is resolved on <html>, where the frame has no font variables. An element',
    '   that carries the font variable classes (app/fonts) and print-fonts resolves the stack',
    '   itself, so the PDF is in Inter. Not print-only: the anesthesia sheet is measured on screen. */',
    '.print-fonts {',
    `  font-family: ${webFontStack('sans')};`,
    `  font-feature-settings: ${fontFeatureTokens.sans};`,
    '}',
    '/* Codes and record numbers in the same frame: Geist Mono, resolved here for the same reason. */',
    '.print-fonts :is(.font-mono, .text-code, code, kbd, pre) {',
    `  font-family: ${webFontStack('mono')};`,
    '}',
    '',
  );
  return lines.join('\n');
}

// --- Email ---

/**
 * The email font stack: Inter where it is installed, then each system's own UI face, then
 * Arial. `-apple-system` is the Apple name (Mail, Safari); Chrome on a Mac only knows
 * `BlinkMacSystemFont`, and without it webmail in Chrome showed Arial. Single quotes, so it
 * can sit inside a `style="..."` attribute.
 */
export const EMAIL_FONT_STACK = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif";
/** Codes people type (verification codes): 0/O and 1/l/I differ in every face here. */
export const EMAIL_MONO_STACK = "'SF Mono', Menlo, Consolas, 'Roboto Mono', 'Courier New', monospace";

/** The smallest text in an email, in px (fine print, footers). */
export const EMAIL_MIN_PX = 13;

export interface EmailSpec {
  fontSize: number;
  lineHeight: number;
  fontWeight: FontWeight;
  mono?: boolean;
  letterSpacing?: string;
}

const fromWeb = (role: 'sectionTitle' | 'cardTitle'): EmailSpec => {
  const w = typeRoles[role].web;
  return { fontSize: w.fontSize, lineHeight: w.lineHeight, fontWeight: w.fontWeight };
};

/**
 * Email roles (px). Headings are the web's section and card titles; body text is the web's
 * reading size (16/24, line height 1.5), which mail apps on phones show without zooming.
 */
export const emailRoles = {
  heading: fromWeb('sectionTitle'),
  subheading: fromWeb('cardTitle'),
  body: { fontSize: typeRoles.reading.web.fontSize, lineHeight: typeRoles.reading.web.lineHeight, fontWeight: 400 },
  small: { fontSize: 14, lineHeight: 21, fontWeight: 400 },
  fine: { fontSize: EMAIL_MIN_PX, lineHeight: 20, fontWeight: 400 },
  code: { fontSize: 24, lineHeight: 32, fontWeight: 700, mono: true, letterSpacing: '0.12em' },
} as const satisfies Record<string, EmailSpec>;

export type EmailRoleName = keyof typeof emailRoles;

/** One email role as `style` declarations (font family, size, line height, weight). */
export function emailTypeCss(role: EmailRoleName): string {
  const r: EmailSpec = emailRoles[role];
  const parts = [
    `font-family: ${r.mono ? EMAIL_MONO_STACK : EMAIL_FONT_STACK}`,
    `font-size: ${r.fontSize}px`,
    `line-height: ${r.lineHeight}px`,
    `font-weight: ${r.fontWeight}`,
  ];
  if (r.letterSpacing) parts.push(`letter-spacing: ${r.letterSpacing}`);
  return `${parts.join('; ')};`;
}
