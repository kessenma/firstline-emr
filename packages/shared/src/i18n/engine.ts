// packages/shared/src/i18n/engine.ts
//
// The message formatter behind the i18n facade: the part of ICU MessageFormat this feature
// uses, and nothing else.
//
//   {name}                                            a value
//   {count, plural, =0 {…} one {…} other {…}}          a plural; # prints the count
//   {kind, select, a {…} other {…}}                    a choice
//   '{' … '}'  and  ''                                  quoting, as in ICU
//
// Left out on purpose: `, number`, `, date`, `, time`, `selectordinal`. A clinical number or
// a date is formatted by the facade first and passed in as a value, so no message asks a
// device formatter for one. A message that uses them does not parse.
//
// No imports and only erasable TypeScript, so plain Node can load this file as it is
// (the review tool does). Do not add an import here.

export type MessagePart =
  | string
  | { arg: string }
  | { pound: true }
  | { arg: string; kind: "plural"; offset: number; cases: { [selector: string]: MessagePart[] } }
  | { arg: string; kind: "select"; cases: { [selector: string]: MessagePart[] } };

/** How many characters of a message are read before it is refused as too long. */
const MAX_LENGTH = 20000;

class Reader {
  text: string;
  at: number;
  constructor(text: string) {
    this.text = text;
    this.at = 0;
  }
  fail(what: string): never {
    throw new SyntaxError(`${what} at ${this.at} in message: ${this.text.slice(0, 80)}`);
  }
  space(): void {
    while (this.at < this.text.length && /\s/.test(this.text[this.at])) this.at++;
  }
  word(): string {
    const m = /^[^\s{},#']+/.exec(this.text.slice(this.at));
    if (!m) this.fail("expected a name");
    this.at += m![0].length;
    return m![0];
  }
  expect(ch: string): void {
    if (this.text[this.at] !== ch) this.fail(`expected ${ch}`);
    this.at++;
  }
}

/** Reads message text up to a closing brace (inside an argument) or the end. */
function readParts(r: Reader, depth: number, inPlural: boolean): MessagePart[] {
  const parts: MessagePart[] = [];
  let text = "";
  const flush = () => {
    if (text) parts.push(text);
    text = "";
  };
  while (r.at < r.text.length) {
    const ch = r.text[r.at];
    if (ch === "'") {
      const next = r.text[r.at + 1];
      if (next === "'") {
        text += "'";
        r.at += 2;
      } else if (next === "{" || next === "}" || (inPlural && next === "#")) {
        // A quoted run: everything up to the next single apostrophe is plain text.
        r.at++;
        for (;;) {
          if (r.at >= r.text.length) break; // ICU: an open quote runs to the end
          if (r.text[r.at] === "'") {
            if (r.text[r.at + 1] === "'") {
              text += "'";
              r.at += 2;
              continue;
            }
            r.at++;
            break;
          }
          text += r.text[r.at++];
        }
      } else {
        text += "'";
        r.at++;
      }
    } else if (ch === "{") {
      flush();
      r.at++;
      parts.push(readArgument(r, depth + 1, inPlural));
    } else if (ch === "}") {
      if (depth === 0) r.fail("unexpected }");
      break;
    } else if (ch === "#" && inPlural) {
      flush();
      parts.push({ pound: true });
      r.at++;
    } else {
      text += ch;
      r.at++;
    }
  }
  flush();
  return parts;
}

function readArgument(r: Reader, depth: number, inPlural: boolean): MessagePart {
  if (depth > 6) r.fail("nested too deep");
  r.space();
  const arg = r.word();
  r.space();
  if (r.text[r.at] === "}") {
    r.at++;
    return { arg };
  }
  r.expect(",");
  r.space();
  const kind = r.word();
  if (kind !== "plural" && kind !== "select") r.fail(`unsupported format "${kind}"`);
  r.space();
  r.expect(",");
  r.space();
  let offset = 0;
  if (kind === "plural" && r.text.startsWith("offset:", r.at)) {
    r.at += "offset:".length;
    r.space();
    const m = /^\d+/.exec(r.text.slice(r.at));
    if (!m) r.fail("expected a number after offset:");
    offset = Number(m![0]);
    r.at += m![0].length;
    r.space();
  }
  const cases: { [selector: string]: MessagePart[] } = {};
  let count = 0;
  while (r.at < r.text.length && r.text[r.at] !== "}") {
    let selector: string;
    if (r.text[r.at] === "=") {
      const m = /^=\d+/.exec(r.text.slice(r.at));
      if (!m || kind !== "plural") r.fail("expected a selector");
      selector = m![0];
      r.at += m![0].length;
    } else {
      selector = r.word();
    }
    if (Object.prototype.hasOwnProperty.call(cases, selector)) r.fail(`selector "${selector}" twice`);
    r.space();
    r.expect("{");
    cases[selector] = readParts(r, depth, kind === "plural" ? true : inPlural);
    r.expect("}");
    r.space();
    count++;
  }
  if (count === 0) r.fail("no cases");
  if (!Object.prototype.hasOwnProperty.call(cases, "other")) r.fail('no "other" case');
  r.expect("}");
  return kind === "plural" ? { arg, kind, offset, cases } : { arg, kind, cases };
}

/** Parses a message. Throws a SyntaxError for anything outside the supported part of ICU. */
export function parseMessage(text: string): MessagePart[] {
  if (text.length > MAX_LENGTH) throw new SyntaxError("message too long");
  const r = new Reader(text);
  const parts = readParts(r, 0, false);
  if (r.at < r.text.length) r.fail("unexpected }");
  return parts;
}

/** True when the text uses a plural or a select, so it must be read as ICU, not as plain text. */
export function hasIcuChoice(text: string): boolean {
  return /\{\s*[^\s{},#']+\s*,/.test(text);
}

/** Names of the values a parsed message takes, sorted. */
export function placeholdersOf(parts: MessagePart[]): string[] {
  const names = new Set<string>();
  const walk = (list: MessagePart[]) => {
    for (const p of list) {
      if (typeof p === "string" || "pound" in p) continue;
      names.add(p.arg);
      if ("cases" in p) for (const key of Object.keys(p.cases)) walk(p.cases[key]);
    }
  };
  walk(parts);
  return [...names].sort();
}

/** Names of the values a plain (non-ICU) source text takes: every `{word}` in it, sorted. */
export function plainPlaceholdersOf(text: string): string[] {
  const names = new Set<string>();
  for (const m of text.matchAll(/\{(\w+)\}/g)) names.add(m[1]);
  return [...names].sort();
}

export interface FormatOptions {
  /** Plural category of a number in the message's language ("one", "few", "other" ...). */
  pluralCategory: (n: number) => string;
  /** Turns a value into the text that is put into the message. */
  show: (value: unknown, name: string) => string;
  /** Prints the count for `#`. */
  showCount: (n: number) => string;
}

/**
 * Fills a parsed message. A value that was not passed stays visible as `{name}`: a gap that
 * shows is better than a gap that hides.
 */
export function formatParts(
  parts: MessagePart[],
  values: { [name: string]: unknown } | undefined,
  options: FormatOptions,
): string {
  const has = (name: string) => !!values && Object.prototype.hasOwnProperty.call(values, name);
  const run = (list: MessagePart[], count: number | null): string => {
    let out = "";
    for (const p of list) {
      if (typeof p === "string") out += p;
      else if ("pound" in p) out += count === null ? "#" : options.showCount(count);
      else if (!("kind" in p)) out += has(p.arg) ? options.show(values![p.arg], p.arg) : `{${p.arg}}`;
      else if (p.kind === "plural") {
        const n = Number(has(p.arg) ? values![p.arg] : NaN);
        const exact = `=${n}`;
        const chosen = Object.prototype.hasOwnProperty.call(p.cases, exact)
          ? p.cases[exact]
          : (Number.isFinite(n) && p.cases[options.pluralCategory(n - p.offset)]) || p.cases.other;
        out += run(chosen, Number.isFinite(n) ? n - p.offset : null);
      } else {
        const key = has(p.arg) ? String(values![p.arg]) : "other";
        const chosen = Object.prototype.hasOwnProperty.call(p.cases, key) ? p.cases[key] : p.cases.other;
        out += run(chosen, count);
      }
    }
    return out;
  };
  return run(parts, null);
}

/**
 * Fills a plain source text: each `{name}` that has a value is replaced, everything else is
 * left exactly as written. English source texts go through this, never through the parser,
 * so an apostrophe or a stray brace in English can never change on the way.
 */
export function fillPlain(
  text: string,
  values: { [name: string]: unknown } | undefined,
  show: (value: unknown, name: string) => string,
): string {
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? show(values[name], name) : whole,
  );
}
