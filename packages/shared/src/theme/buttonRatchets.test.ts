// Ratchet for the OLD Button names (design-system plan D7, Phase 5a): how often each pre-5a
// variant and size name is still used in apps/web. New code passes `intent` (and the new sizes);
// the counts may only go down, and Phase 5c takes them to 0 and deletes the aliases.
//
// Counted: every `<Button ...>` opening tag and every `buttonVariants({ ... })` call in apps/web
// (tests, __tests__, __fixtures__ and components/ui/button.tsx itself left out).
// - `variant="x"` counts for x; `variant={cond ? "a" : "b"}` counts every old name in it;
//   `variant={someVariable}` counts as "variant-expression" (it may hold an old name).
// - no `variant` and no `intent` counts as "variant-implicit-default" (today's default).
// - without `intent`, `size` is an old size: counted per name, missing = "size-implicit-default".
// - imports of the old components/ui/iconButton (replaced by IconButton in button.tsx).
// The allow file holds the ceilings; lower a number in the same commit that lowers the count.
// Print the counts: RATCHET_PRINT=1 bun test src/theme/buttonRatchets.test.ts
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'fs';
import { join, relative, resolve } from 'path';

const repo = resolve(import.meta.dir, '../../../..');
const web = join(repo, 'apps/web');
const allowPath = join(import.meta.dir, 'buttonRatchets.allow.json');
const allow: Record<string, number> = JSON.parse(readFileSync(allowPath, 'utf8'));

export const LEGACY_VARIANTS = [
  'default',
  'destructive',
  'outline',
  'secondary',
  'ghost',
  'link',
  'orange',
  'orangeOutline',
  'darkBlueOutline',
  'lightOrangeOutline',
  'doctorBackground',
  'doctorOutline',
  'triageBackground',
  'triageOutline',
  'medEvacBackground',
  'medEvacOutline',
  'submit',
] as const;
export const LEGACY_SIZES = ['default', 'sm', 'lg', 'icon'] as const;
/** Old names that are colour or role names: counted wherever they appear quoted. (`orange`
 * alone is also a palette word, so it is counted only on Buttons.) */
const ANYWHERE = new Set<string>([
  'orangeOutline',
  'darkBlueOutline',
  'lightOrangeOutline',
  'doctorBackground',
  'doctorOutline',
  'triageBackground',
  'triageOutline',
  'medEvacBackground',
  'medEvacOutline',
]);
const INTENT_ONLY = ['loading', 'leftIcon', 'rightIcon', 'shape'];

const SKIP_DIRS = new Set(['node_modules', '.next', '.turbo', 'out', 'dist', 'build', 'coverage', 'public', '__tests__', '__mocks__', '__fixtures__']);
const SKIP_FILES = new Set([join(web, 'components/ui/button.tsx')]);

function files(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) out.push(...files(path));
    } else if (/\.(tsx|jsx|ts|js)$/.test(entry.name) && !/\.(test|spec)\.[jt]sx?$/.test(entry.name) && !SKIP_FILES.has(path)) {
      out.push(path);
    }
  }
  return out;
}

/** Text of each `<Button ...>` opening tag (attributes only), braces and strings respected. */
export function buttonTags(src: string): string[] {
  const tags: string[] = [];
  const open = /<Button(?=[\s/>])/g;
  for (let m = open.exec(src); m; m = open.exec(src)) {
    let i = m.index + m[0].length;
    let depth = 0;
    let quote: string | null = null;
    const start = i;
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = null;
      } else if (c === '"' || c === "'" || c === '`') {
        quote = c;
      } else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    tags.push(src.slice(start, i));
  }
  return tags;
}

interface Attr {
  /** a plain string value */
  literal?: string;
  /** string literals inside an expression value */
  strings?: string[];
}

/** Reads `name="x"` or `name={...}` at the top level of a tag's attribute text. */
export function attr(tag: string, name: string): Attr | null {
  const re = new RegExp(`(?:^|\\s)${name}=`, 'g');
  let depth = 0;
  for (let m = re.exec(tag); m; m = re.exec(tag)) {
    // only top-level matches: count braces before the match
    depth = 0;
    let quote: string | null = null;
    for (let i = 0; i < m.index; i++) {
      const c = tag[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = null;
      } else if (c === '"' || c === "'" || c === '`') quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
    }
    if (depth !== 0 || quote) continue;
    let i = m.index + m[0].length;
    const c = tag[i];
    if (c === '"' || c === "'") return { literal: tag.slice(i + 1, tag.indexOf(c, i + 1)) };
    if (c === '{') {
      let d = 0;
      const start = i;
      for (; i < tag.length; i++) {
        if (tag[i] === '{') d++;
        else if (tag[i] === '}' && --d === 0) break;
      }
      const expr = tag.slice(start + 1, i);
      const single = /^\s*["'`]([\w-]+)["'`]\s*$/.exec(expr);
      if (single) return { literal: single[1] };
      return { strings: [...expr.matchAll(/["'`]([\w-]+)["'`]/g)].map((x) => x[1]) };
    }
  }
  return null;
}

/** `buttonVariants({ ... })` calls: their object text (no nested braces in practice). */
function buttonVariantCalls(src: string): string[] {
  return [...src.matchAll(/buttonVariants\(\s*(\{[^}]*\})?\s*\)/g)].map((m) => m[1] ?? '');
}

function objectProp(obj: string, name: string): Attr | null {
  const m = new RegExp(`\\b${name}\\s*:\\s*(["'\`])([\\w-]+)\\1`).exec(obj);
  if (m) return { literal: m[2] };
  if (new RegExp(`\\b${name}\\b`).test(obj)) return { strings: [] };
  return null;
}

export function countLegacy(sources: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  const add = (key: string) => (counts[key] = (counts[key] ?? 0) + 1);
  const variantNames = new Set<string>(LEGACY_VARIANTS);
  const sizeNames = new Set<string>(LEGACY_SIZES);

  const tally = (intent: Attr | null, variant: Attr | null, size: Attr | null) => {
    if (intent) return; // the new set
    if (!variant) add('variant-implicit-default');
    else if (variant.literal !== undefined) {
      if (variantNames.has(variant.literal) && !ANYWHERE.has(variant.literal)) add(`variant-${variant.literal}`);
    } else {
      const old = (variant.strings ?? []).filter((s) => variantNames.has(s));
      if (old.length) old.filter((s) => !ANYWHERE.has(s)).forEach((s) => add(`variant-${s}`));
      else add('variant-expression');
    }
    if (!size) add('size-implicit-default');
    else if (size.literal !== undefined) {
      if (sizeNames.has(size.literal)) add(`size-${size.literal}`);
    } else {
      const old = (size.strings ?? []).filter((s) => sizeNames.has(s));
      if (old.length) old.forEach((s) => add(`size-${s}`));
      else add('size-expression');
    }
  };

  for (const src of sources) {
    for (const tag of buttonTags(src)) {
      const intent = attr(tag, 'intent');
      tally(intent, attr(tag, 'variant'), attr(tag, 'size'));
      // These props work only with `intent`; on an old-style Button they are dropped.
      if (!intent && INTENT_ONLY.some((p) => attr(tag, p) || new RegExp(`(?:^|\\s)${p}(?=[\\s/]|$)`).test(tag))) {
        add('intent-only-props-without-intent');
      }
    }
    for (const obj of buttonVariantCalls(src)) {
      tally(objectProp(obj, 'intent'), objectProp(obj, 'variant'), objectProp(obj, 'size'));
    }
    // Colour and role names mean nothing but a Button variant: counted wherever they are quoted
    // (RoleIcon keeps them in a map and passes `variant={...}`).
    for (const name of ANYWHERE) {
      const n = (src.match(new RegExp(`["'\`]${name}["'\`]`, 'g')) ?? []).length;
      if (n) counts[`variant-${name}`] = (counts[`variant-${name}`] ?? 0) + n;
    }
    counts['legacy-iconButton-import'] =
      (counts['legacy-iconButton-import'] ?? 0) + (src.match(/from\s+["'][^"']*ui\/iconButton["']/g) ?? []).length;
  }
  return counts;
}

describe('old Button names (counts may only go down)', () => {
  const paths = files(web);
  const counts = countLegacy(paths.map((p) => readFileSync(p, 'utf8')));
  const ids = [
    ...LEGACY_VARIANTS.map((v) => `variant-${v}`),
    'variant-implicit-default',
    'variant-expression',
    ...LEGACY_SIZES.map((s) => `size-${s}`),
    'size-implicit-default',
    'size-expression',
    'legacy-iconButton-import',
    'intent-only-props-without-intent',
  ];

  if (process.env.RATCHET_PRINT) {
    console.log(JSON.stringify(Object.fromEntries(ids.map((id) => [id, counts[id] ?? 0])), null, 2));
  }

  test('every counted name has a ceiling and every ceiling a name', () => {
    expect(Object.keys(allow).sort()).toEqual([...ids].sort());
  });

  test.each(ids.map((id) => [id] as const))('%s', (id) => {
    const total = counts[id] ?? 0;
    const ceiling = allow[id];
    if (total > ceiling) {
      console.error(
        `${id}: ${total}, ceiling ${ceiling}. New code uses <Button intent=...> with the new sizes ` +
          `(sm md lg icon-sm icon icon-lg) or IconButton from components/ui/button.`,
      );
    }
    if (total < ceiling) {
      console.error(`${id}: ${total}, below the ceiling ${ceiling}. Lower it to ${total} in ${relative(repo, allowPath)}.`);
    }
    expect(total).toBe(ceiling);
  });
});

describe('the counter itself', () => {
  test('reads literals, expressions, implicit defaults and skips intent', () => {
    const src = [
      '<Button>a</Button>',
      '<Button variant="outline" size="sm" onClick={() => x > 1}>b</Button>',
      '<Button variant={on ? "default" : "outline"} size={big ? "lg" : "sm"}>c</Button>',
      '<Button variant={v}>d</Button>',
      '<Button intent="primary" size="sm">e</Button>',
      '<ButtonGroup variant="x" />',
      '<Button variant="outline" loading={busy}>f</Button>',
      'const roleVariant = { doctor: "doctorOutline" };',
      'buttonVariants({ variant: "ghost", size: "icon" })',
      'buttonVariants({ size: "sm" })',
      'buttonVariants({ intent: "outline" })',
      'import { IconButton } from "@/components/ui/iconButton";',
    ].join('\n');
    expect(countLegacy([src])).toEqual({
      'variant-implicit-default': 2,
      'variant-outline': 3,
      'variant-default': 1,
      'variant-expression': 1,
      'variant-ghost': 1,
      'variant-doctorOutline': 1,
      'size-implicit-default': 3,
      'size-sm': 3,
      'size-lg': 1,
      'size-icon': 1,
      'legacy-iconButton-import': 1,
      'intent-only-props-without-intent': 1,
    });
  });
});
