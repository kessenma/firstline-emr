// Docs reading roles (Phase 8): the generated variables follow typeRoles' docs numbers, the
// docs stylesheet reads them, and the colours the docs now use for code comments and shot
// badges reach 4.5:1 (D1, D2 in the docs findings).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join, resolve } from 'path';
import { contrastRatio } from '../org/colors';
import { docsReading, docsReadingCss, docsReadingRoles, docsRoleVariables } from './docsReadingCss';
import { legacyDocs } from './semantic';
import { buildThemeFiles } from './themeCss';
import { typeRoles } from './typography';

const repo = resolve(import.meta.dir, '../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');

describe('docs reading variables', () => {
  const css = docsReadingCss();

  test.each(docsReadingRoles.map((r) => [r]))('%s: every docs number becomes a variable', (role) => {
    const spec = typeRoles[role].docs;
    expect(spec).toBeDefined();
    for (const [name, value] of docsRoleVariables(role, spec!)) {
      expect(css).toContain(`  ${name}: ${value};`);
    }
  });

  test('the measure and the code floor are written', () => {
    expect(css).toContain(`--docs-measure: ${docsReading.measure};`);
    expect(css).toContain(`--docs-caption-measure: ${docsReading.captionMeasure};`);
    expect(css).toContain(`--docs-code-min: ${docsReading.codeMin};`);
  });

  test('the docs theme file carries the reading section after the colours', () => {
    const file = buildThemeFiles()['apps/docs/app/theme.generated.css'];
    expect(file.indexOf('--color-fd-background')).toBeLessThan(file.indexOf('--docs-measure'));
  });
});

describe('docs global.css uses the reading variables', () => {
  const css = read('apps/docs/app/global.css');

  test.each([
    '--docs-measure',
    '--docs-display-size',
    '--docs-section-title-size',
    '--docs-card-title-size',
    '--docs-body-line-height',
    '--docs-caption-size',
    '--docs-code-size',
    '--docs-overline-tracking',
  ])('reads %s', (name) => {
    expect(css).toContain(`var(${name})`);
  });

  test('code comments are recoloured in light and dark', () => {
    expect(css).toMatch(/--shiki-light:#6a737d' i\]\s*{\s*color: var\(--color-fd-muted-foreground\)/);
    expect(css).toMatch(/--shiki-dark:#6a737d' i\]\s*{\s*color: var\(--color-fd-muted-foreground\)/);
  });
});

describe('docs contrast (4.5:1 for 12-13 px text)', () => {
  test('code comments: muted text on the code block background', () => {
    expect(contrastRatio(legacyDocs.light['muted-foreground'], legacyDocs.light.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(legacyDocs.dark['muted-foreground'], legacyDocs.dark.card)).toBeGreaterThanOrEqual(4.5);
  });

  test('shot note badges: primary-foreground digits on primary', () => {
    expect(contrastRatio(legacyDocs.light['primary-foreground'], legacyDocs.light.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(legacyDocs.dark['primary-foreground'], legacyDocs.dark.primary)).toBeGreaterThanOrEqual(4.5);
  });

  test('shot badges use the primary-foreground colour, not white', () => {
    const shot = read('apps/docs/components/shot.tsx');
    expect(shot).not.toMatch(/bg-fd-primary[^"]*text-white/);
    expect(shot.match(/bg-fd-primary[^"]*text-fd-primary-foreground/g)?.length).toBe(2);
  });
});
