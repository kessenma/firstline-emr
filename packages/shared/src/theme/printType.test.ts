// Print and email type (plan Phase 10, Q13): sizes in points with nothing under 7 pt, line
// heights that hold the text, the email stack and its sizes.
import { describe, expect, test } from 'bun:test';
import {
  EMAIL_FONT_STACK,
  EMAIL_MIN_PX,
  EMAIL_MONO_STACK,
  PRINT_MIN_PT,
  emailRoles,
  emailTypeCss,
  printRoleClass,
  printPaper,
  printRoleStyle,
  printRoles,
  ptToPx,
  smallestScaleFor,
  webPrintCss,
} from './printType';
import { typeRoles } from './typography';
import { contrastRatio } from '../org/colors';

const print = Object.entries(printRoles);

describe('print roles (pt)', () => {
  test('the plan scale: title 14, section 11, body 10 (dense 9.5), label 8, fine 7', () => {
    expect(printRoles.title.fontSize).toBe(14);
    expect(printRoles.section.fontSize).toBe(11);
    expect(printRoles.body.fontSize).toBe(10);
    expect(printRoles.bodyDense.fontSize).toBe(9.5);
    expect(printRoles.label.fontSize).toBe(8);
    expect(printRoles.fine.fontSize).toBe(7);
  });

  test.each(print)('%s: nothing under the 7 pt minimum', (_name, r) => {
    expect(r.fontSize).toBeGreaterThanOrEqual(PRINT_MIN_PT);
  });

  test.each(print)('%s: line height in whole points, 1.2-1.35 times the size', (_name, r) => {
    expect(Number.isInteger(r.lineHeight)).toBe(true);
    expect(r.lineHeight / r.fontSize).toBeGreaterThanOrEqual(1.2);
    expect(r.lineHeight / r.fontSize).toBeLessThanOrEqual(1.35);
  });

  test('sizes fall from title to fine', () => {
    const sizes = [printRoles.title, printRoles.section, printRoles.body, printRoles.bodyDense, printRoles.label, printRoles.fine].map(
      (r) => r.fontSize,
    );
    expect([...sizes].sort((a, b) => b - a)).toEqual(sizes);
  });

  test('inline style values carry the unit', () => {
    expect(printRoleStyle('bodyDense')).toEqual({ fontSize: '9.5pt', lineHeight: '12pt', fontWeight: 400 });
    expect(printRoleStyle('title').fontSize).toBe('14pt');
  });

  test('points to CSS pixels: 72 pt is 96 px', () => {
    expect(ptToPx(72)).toBe(96);
    expect(ptToPx(7.5)).toBe(10);
  });

  test('a sheet may shrink only as far as its smallest text stays at 7 pt', () => {
    expect(smallestScaleFor(8)).toBe(0.875);
    expect(smallestScaleFor(7)).toBe(1);
    expect(smallestScaleFor(6)).toBe(1);
    for (const pt of [7.5, 8, 9.5, 10, 14]) {
      expect(pt * smallestScaleFor(pt)).toBeGreaterThanOrEqual(PRINT_MIN_PT);
    }
  });

  test('the print CSS: one class per role, pt units, under @media print, not in a layer', () => {
    const css = webPrintCss();
    expect(css).toContain('@media print {');
    expect(css).not.toContain('@layer');
    for (const [name, r] of print) {
      const cls = printRoleClass(name as keyof typeof printRoles);
      expect(css).toContain(`.${cls} {\n    font-size: ${r.fontSize}pt;\n    line-height: ${r.lineHeight}pt;\n  }`);
    }
    expect(printRoleClass('bodyDense')).toBe('print-body-dense');
    expect(css).toContain('.print-paper {\n    background-color: #ffffff;\n    color: #111111;\n  }');
  });

  test('print-fonts: the full sans stack with the l/I variants, resolved where the font variables are', () => {
    const css = webPrintCss();
    const rule = css.slice(css.indexOf('.print-fonts {'));
    expect(rule).toContain('var(--font-inter), Inter,');
    expect(rule).toContain('font-feature-settings: "cv05", "cv08";');
    expect(rule).toContain('.print-fonts :is(.font-mono, .text-code, code, kbd, pre) {');
    expect(rule).toContain('var(--font-geist-mono), "Geist Mono",');
    // Outside @media print: the anesthesia sheet is laid out (and measured) on screen.
    expect(css.indexOf('.print-fonts {')).toBeGreaterThan(css.lastIndexOf('}\n\n'));
  });

  test('paper colours: near-black text and the grey labels read well on white', () => {
    expect(contrastRatio(printPaper.text, printPaper.background)).toBeGreaterThanOrEqual(15);
    expect(contrastRatio(printPaper.muted, printPaper.background)).toBeGreaterThanOrEqual(7);
  });
});

describe('email type (px)', () => {
  test('the stack: Inter, then the system faces, then Arial; no web font', () => {
    expect(EMAIL_FONT_STACK).toBe("Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif");
    // Safe inside style="...": no double quotes.
    expect(EMAIL_FONT_STACK).not.toContain('"');
    expect(EMAIL_MONO_STACK).not.toContain('"');
    expect(EMAIL_MONO_STACK.endsWith('monospace')).toBe(true);
  });

  test('body text is the reading size, 16 px on a 1.5 line height', () => {
    expect(emailRoles.body.fontSize).toBe(16);
    expect(emailRoles.body.lineHeight / emailRoles.body.fontSize).toBe(1.5);
  });

  test('headings are the web section and card titles', () => {
    expect(emailRoles.heading.fontSize).toBe(typeRoles.sectionTitle.web.fontSize);
    expect(emailRoles.heading.lineHeight).toBe(typeRoles.sectionTitle.web.lineHeight);
    expect(emailRoles.subheading.fontSize).toBe(typeRoles.cardTitle.web.fontSize);
  });

  test.each(Object.entries(emailRoles))('%s: at least the email minimum, line height holds the text', (_n, r) => {
    expect(r.fontSize).toBeGreaterThanOrEqual(EMAIL_MIN_PX);
    expect(r.lineHeight).toBeGreaterThanOrEqual(r.fontSize * 1.2);
  });

  test('a role as style declarations', () => {
    expect(emailTypeCss('body')).toBe(
      "font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-size: 16px; line-height: 24px; font-weight: 400;",
    );
    expect(emailTypeCss('code')).toContain(`font-family: ${EMAIL_MONO_STACK};`);
    expect(emailTypeCss('code')).toContain('letter-spacing: 0.12em;');
  });
});
