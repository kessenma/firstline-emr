// Helpers for pages that point at files in the Firstline repository.
// Shared by the MDX components (components/source.tsx) and the checker
// (scripts/code-refs.mjs), so both read the repo the same way.
//
// Plain JavaScript on purpose: the checker runs with bare `node` (CI, the
// Dockerfile's pruner stage) before any dependencies are installed.

import { existsSync } from "node:fs";
import path from "node:path";

/** Repository root: the nearest folder above `start` with pnpm-workspace.yaml. */
export function findRepoRoot(start = process.cwd()) {
  if (process.env.FIRSTLINE_REPO_ROOT)
    return path.resolve(process.env.FIRSTLINE_REPO_ROOT);
  let dir = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return path.resolve(start, "../..");
    dir = parent;
  }
}

/** Normalises a repo path as written in a page: no leading `./` or `/`. */
export function cleanRepoPath(p) {
  return p.trim().replace(/^\.?\/+/, "");
}

// Same comment styles Fumadocs' <include> understands for `file#region`.
const REGION_START =
  /^\s*(?:\/\/|#|<!--|\/\*|--|::|@?REM|\(\*)\s*#?region\b\s*(.*?)\s*(?:-->|\*\/|\*\))?\s*$/;

/** True when `content` has a `#region <name>` marker. */
export function hasRegion(content, name) {
  return content
    .split(/\r?\n/)
    .some((line) => REGION_START.exec(line)?.[1] === name);
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Index just past the bracket that closes the one at `open`, skipping strings and comments. */
function matchBracket(src, open) {
  const pairs = { "[": "]", "{": "}", "(": ")" };
  const stack = [pairs[src[open]]];
  for (let i = open + 1; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === "\\") i++;
    } else if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && src[i + 1] === "*") {
      i = src.indexOf("*/", i + 2);
      if (i === -1) return -1;
      i++;
    } else if (pairs[c]) {
      stack.push(pairs[c]);
    } else if (c === stack[stack.length - 1]) {
      stack.pop();
      if (stack.length === 0) return i + 1;
    }
  }
  return -1;
}

const STRING = /(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;

/**
 * The string values of an exported list in a TypeScript/JavaScript file:
 *   export const NAME = ['a', 'b']            -> a, b
 *   export const NAME: Record<K, V> = { k: 'a' } -> a      (values, not keys)
 *   export enum NAME { A = 'a', B = 'b' }     -> a, b
 * Returns undefined when the export isn't there.
 */
export function extractValues(content, name) {
  const decl = new RegExp(
    `export\\s+(?:declare\\s+)?(const|let|enum)\\s+${escapeRegExp(name)}\\b`,
  ).exec(content);
  if (!decl) return undefined;
  let from = decl.index + decl[0].length;
  if (decl[1] !== "enum") {
    const eq = content.slice(from).search(/=(?!>)/);
    if (eq === -1) return undefined;
    from += eq + 1;
  }
  const open = content.slice(from).search(/[[{]/);
  if (open === -1) return undefined;
  const start = from + open;
  const end = matchBracket(content, start);
  if (end === -1) return undefined;
  const body = content
    .slice(start + 1, end - 1)
    .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

  const values = [];
  if (content[start] === "[") {
    for (const m of body.matchAll(STRING)) values.push(m[2]);
  } else {
    for (const m of body.matchAll(/[:=]\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g))
      values.push(m[2]);
  }
  return values;
}
