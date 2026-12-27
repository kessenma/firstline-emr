// Type and radius tokens: the rules of the plan (D4, D5, Q5) and the old exports the phone
// still reads, pinned so Phase 0 changes nothing for it.
import { describe, expect, test } from 'bun:test';
import { borderRadius, radii, typographyScale } from './spacing';
import { fontFamilyTokens, typeRoles, typeScale, webFontStack, type TypeSpec } from './typography';

const platforms = ['web', 'native', 'docs'] as const;
const specs = Object.entries(typeRoles).flatMap(([role, r]) =>
  platforms
    .map((p) => [role, p, (r as Record<string, unknown>)[p] as TypeSpec | undefined] as const)
    .filter(([, , s]) => s !== undefined)
    .map(([role, p, s]) => ({ name: `${role} (${p})`, role, platform: p, spec: s! })),
);

describe('type roles', () => {
  test('every role has web and phone numbers', () => {
    for (const [role, r] of Object.entries(typeRoles)) {
      expect(r.web, role).toBeDefined();
      expect(r.native, role).toBeDefined();
    }
  });

  test.each(specs.map((s) => [s.name, s] as const))('%s: whole-pixel line height', (_n, s) => {
    if (s.spec.lineHeight !== undefined) expect(Number.isInteger(s.spec.lineHeight)).toBe(true);
  });

  test.each(specs.map((s) => [s.name, s] as const))('%s: line height at least the size', (_n, s) => {
    if (typeof s.spec.fontSize === 'number' && s.spec.lineHeight !== undefined) {
      expect(s.spec.lineHeight).toBeGreaterThanOrEqual(s.spec.fontSize);
    }
  });

  test.each(specs.map((s) => [s.name, s] as const))('%s: minimum sizes (Q5)', (_n, s) => {
    if (typeof s.spec.fontSize !== 'number') return;
    // 11 only for uppercase labels and badges, content >= 12, clinical values >= 14
    if (s.spec.textTransform === 'uppercase') expect(s.spec.fontSize).toBeGreaterThanOrEqual(11);
    else expect(s.spec.fontSize).toBeGreaterThanOrEqual(12);
    if (s.role === 'value' || s.role === 'body') expect(s.spec.fontSize).toBeGreaterThanOrEqual(14);
  });

  test('web and docs sizes are steps of the scale', () => {
    const steps = Object.keys(typeScale).map(Number);
    for (const s of specs.filter((x) => x.platform !== 'native')) {
      if (typeof s.spec.fontSize === 'number') expect(steps, s.name).toContain(s.spec.fontSize);
    }
  });

  test('the scale is the plan list (11 12 13 14 16 18 20 24 28 32)', () => {
    expect(Object.keys(typeScale).map(Number)).toEqual([11, 12, 13, 14, 16, 18, 20, 24, 28, 32]);
    for (const [key, step] of Object.entries(typeScale)) expect(step.fontSize).toBe(Number(key));
  });
});

describe('font families', () => {
  test('every web stack names an Arabic face and ends in a generic family', () => {
    for (const role of ['sans', 'mono'] as const) {
      const stack = webFontStack(role);
      expect(stack).toMatch(/Arabic|Geeza/);
      expect(stack).toMatch(/(sans-serif|monospace)$/);
    }
  });

  test('no role names a family other than sans or mono (Q4: Inter, Geist Mono)', () => {
    for (const s of specs) expect(['sans', 'mono', undefined], s.name).toContain(s.spec.family);
  });

  test('docs page title: Inter 600, 32/38, -0.02em; 28/34 on phones (docsReading)', () => {
    expect(typeRoles.display.docs).toEqual({ fontSize: 32, lineHeight: 38, fontWeight: 600, letterSpacing: '-0.02em' });
  });

  test('native names are static instances named by PostScript name (no variable fonts)', () => {
    for (const names of Object.values(fontFamilyTokens.native)) {
      for (const name of Object.values(names)) expect(name).toMatch(/^[A-Za-z]+-[A-Za-z]+$/);
    }
  });
});

describe('old exports the phone reads stay as they were', () => {
  test('typographyScale (phone names, base = 14)', () => {
    expect({ ...typographyScale }).toEqual({
      xs: 11,
      sm: 12,
      base: 14,
      md: 16,
      lg: 18,
      xl: 20,
      xxl: 24,
      xxxl: 28,
      huge: 32,
      massive: 40,
    });
  });

  test('borderRadius (phone names, md = 8)', () => {
    expect({ ...borderRadius }).toEqual({
      none: 0,
      xs: 4,
      sm: 6,
      md: 8,
      lg: 12,
      xl: 16,
      xxl: 20,
      full: 9999,
      pill: 99,
    });
  });

  test("radii use Tailwind's names and the values the web renders (md = 6)", () => {
    expect(radii.sm).toBe(4);
    expect(radii.md).toBe(6);
    expect(radii.lg).toBe(8);
    expect(radii.xl).toBe(12);
  });
});
