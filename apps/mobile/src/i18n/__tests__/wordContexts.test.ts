// The phone draws a word in the same meaning (context) as the web, so one meaning has one
// translation row on both apps (docs/features/languages/README.md, word contexts).
import { readFileSync } from 'fs';
import { join } from 'path';
import { LISTED_LABELS } from '../words';

const WEB_LABELS = join(__dirname, '../../../../web/lib/i18n/labels.ts');

/** `english` → contexts the web marks it with ('' = no context). */
function webContexts(): Map<string, Set<string>> {
  const text = readFileSync(WEB_LABELS, 'utf8');
  const found = new Map<string, Set<string>>();
  const re = /msg\("((?:[^"\\]|\\.)*)"(?:,\s*\{\s*context:\s*"([^"]*)"\s*\})?\)/g;
  for (const m of text.matchAll(re)) {
    const set = found.get(m[1]) ?? new Set<string>();
    set.add(m[2] ?? '');
    found.set(m[1], set);
  }
  return found;
}

describe('word contexts, phone and web', () => {
  const web = webContexts();

  it('reads the web list', () => {
    expect(web.get('Problems')).toContain('chart list');
    expect(web.get('In person')).toEqual(new Set(['visit']));
  });

  // The phone names a running visit "Open"; the web says "In progress" for the same state. Both
  // carry the meaning "visit", so neither shares a row with the plain word. Changing the phone's
  // English word is the owner's call (seen-phone.md → Phase 5).
  const PHONE_ONLY = new Set(['Open']);

  it('marks every word the web also lists with one of the web\u2019s meanings', () => {
    const differ = LISTED_LABELS.filter(
      (d) => !PHONE_ONLY.has(d.message) && web.has(d.message) && !web.get(d.message)!.has(d.context ?? ''),
    ).map(
      (d) => `${d.message} (${d.context ?? 'none'}; web: ${[...web.get(d.message)!].join(', ') || 'none'})`,
    );
    expect(differ).toEqual([]);
  });

  it('draws the chart lists and the kinds of a visit in their meaning', () => {
    const ctx = (message: string) => LISTED_LABELS.find((d) => d.message === message)?.context;
    expect(ctx('Problems')).toBe('chart list');
    expect(ctx('Started')).toBe('chart list');
    expect(ctx('Home visit')).toBe('visit');
    expect(ctx('Video')).toBe('visit');
  });
});
