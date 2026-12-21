// packages/shared/src/api-scan/index.ts
//
// Finds the API paths a client names in its source, so a test can check each one against
// the server's route files (edge audit API-23). Text in, data out: no file system here.
// The phone's jest test and the web's bun test read the files and the route table
// themselves (apps/mobile/src/config/__tests__/apiUrls.test.ts,
// apps/web/app/api/clientRoutes.test.ts).
//
// What counts as a call:
// - any string or template literal holding `/api/...` (`${getBaseUrl()}/api/x`,
//   `fetch("/api/x")`, `apiClient.post('/api/x')`), unless it names another host;
// - with `relativeTopFolders`, a literal that starts with one of the server's top-level
//   API folders (`/admin/...`, `/user-settings/...`): the phone's getApiUrl()-relative
//   paths and wrappers such as adminApi.request('/admin/GET/x').
// Comments are skipped. `${...}` becomes one path segment; a `${qs}` glued to the end of
// the last segment counts as a query string.

export interface ApiLiteral {
  start: number;
  end: number;
  /** The literal's text, with each `${...}` replaced by "\u0000". */
  content: string;
}

/** Every string and template literal outside comments, in source order. */
export function sourceLiterals(text: string): ApiLiteral[] {
  const out: ApiLiteral[] = [];
  const n = text.length;

  const scanTemplate = (i: number): number => {
    const start = i;
    let content = "";
    while (i < n) {
      const c = text[i];
      if (c === "\\") {
        content += text.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === "`") {
        out.push({ start: start - 1, end: i + 1, content });
        return i + 1;
      }
      if (c === "$" && text[i + 1] === "{") {
        i = scanCode(i + 2, true);
        content += "\u0000";
        continue;
      }
      content += c;
      i += 1;
    }
    return i;
  };

  // A `/` starts a regular expression (not a division) after these, or at the start.
  const regexCanStart = (i: number): boolean => {
    let j = i - 1;
    while (j >= 0 && /\s/.test(text[j])) j -= 1;
    if (j < 0) return true;
    if ("(,=:[!&|?{};+-*%<>~^".includes(text[j])) return true;
    return /\b(?:return|typeof|case|in|of|delete|void|throw|new)$/.test(text.slice(Math.max(0, j - 9), j + 1));
  };

  const skipRegex = (i: number): number => {
    let j = i + 1;
    let inClass = false;
    while (j < n && text[j] !== "\n") {
      const c = text[j];
      if (c === "\\") j += 2;
      else {
        if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) return j + 1;
        j += 1;
      }
    }
    return i + 1; // not a regex after all: treat the slash as an operator
  };

  const scanCode = (i: number, stopAtBrace: boolean): number => {
    let depth = 0;
    while (i < n) {
      const c = text[i];
      if (c === "/" && text[i + 1] === "/") {
        const j = text.indexOf("\n", i);
        i = j < 0 ? n : j;
        continue;
      }
      if (c === "/" && text[i + 1] === "*") {
        const j = text.indexOf("*/", i + 2);
        i = j < 0 ? n : j + 2;
        continue;
      }
      if (c === "/" && regexCanStart(i)) {
        i = skipRegex(i);
        continue;
      }
      if (c === "'" || c === '"') {
        let j = i + 1;
        while (j < n && text[j] !== c && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
        out.push({ start: i, end: j + 1, content: text.slice(i + 1, j) });
        i = j + 1;
        continue;
      }
      if (c === "`") {
        i = scanTemplate(i + 1);
        continue;
      }
      if (stopAtBrace) {
        if (c === "{") depth += 1;
        else if (c === "}") {
          if (depth === 0) return i + 1;
          depth -= 1;
        }
      }
      i += 1;
    }
    return i;
  };

  scanCode(0, false);
  return out.sort((a, b) => a.start - b.start);
}

/** Path segments after /api; `:p` stands for a part built at run time. */
export function apiPathSegments(path: string): string[] {
  const clean = path.split("?")[0].split("#")[0];
  const segs = clean.split("/").filter(Boolean);
  if (segs[0] === "api") segs.shift();
  return segs.map((seg, k) => {
    if (!seg.includes("\u0000")) return seg;
    // `/foo${qs}` at the end: a query string glued on.
    if (k === segs.length - 1 && seg.endsWith("\u0000") && !seg.startsWith("\u0000")) {
      return seg.replace(/\u0000/g, "");
    }
    return ":p";
  });
}

export interface RouteEntry {
  /** Folder names under app/api, `(group)` folders dropped: ["admin", "GET", "users", "[id]"]. */
  segs: string[];
  /** Exported handlers: GET, POST, ... */
  methods: string[];
}

const isParam = (seg: string) => /^\[[^.\]]+\]$/.test(seg);

/** Routes matching the segments. `:p` matches only `[param]` folders unless `loose`. */
export function matchRoutes(routes: readonly RouteEntry[], segs: readonly string[], loose = false): RouteEntry[] {
  return routes.filter((route) => {
    let i = 0;
    for (const folder of route.segs) {
      if (folder.startsWith("[[...")) return true;
      if (folder.startsWith("[...")) return i < segs.length;
      if (i >= segs.length) return false;
      const seg = segs[i];
      const ok = seg === folder || isParam(folder) || (loose && seg === ":p");
      if (!ok) return false;
      i += 1;
    }
    return i === segs.length;
  });
}

const METHOD_IN_OPTIONS = /method\s*:\s*['"`](GET|POST|PUT|PATCH|DELETE)['"`]/i;
const CALL_BEFORE = /\b(?:apiClient|api|axios|client|http)\s*\.\s*(get|post|put|patch|delete)\s*(?:<[^>]*>)?\s*\(\s*$/i;
// request('POST', '/x') / request<T>('PATCH', `/x/${id}`)
const METHOD_ARG_BEFORE = /['"](GET|POST|PUT|PATCH|DELETE)['"]\s*,\s*$/;
// { method: 'PATCH', path: `/x/${id}` }
const OPTION_BEFORE = /method\s*:\s*['"](GET|POST|PUT|PATCH|DELETE)['"]\s*,\s*(?:path|url)\s*:\s*$/i;
const BOUNDARY = /;|\n\s*(?:export\s+)?(?:async\s+)?function\b/;

export interface MethodGuess {
  method: string;
  /** "default" means nothing in the code said which method: a wrapper may set it. */
  source: "call" | "argument" | "option" | "default" | "dynamic";
}

/**
 * The HTTP method a call uses: from `apiClient.post(` / `axios.patch(` or a
 * `request('POST', ` right before the path, else from a `method: '...'` in the same
 * statement, else GET ("default": a wrapper may set another one).
 */
export function guessMethod(text: string, lit: ApiLiteral, nextStart?: number): MethodGuess {
  const before = text.slice(Math.max(0, lit.start - 120), lit.start);
  const call = CALL_BEFORE.exec(before);
  if (call) return { method: call[1].toUpperCase(), source: "call" };
  const arg = METHOD_ARG_BEFORE.exec(before) ?? OPTION_BEFORE.exec(before);
  if (arg) return { method: arg[1].toUpperCase(), source: "argument" };
  let window = text.slice(lit.end, Math.min(lit.end + 600, nextStart ?? text.length));
  const cut = BOUNDARY.exec(window);
  if (cut) window = window.slice(0, cut.index);
  const m = METHOD_IN_OPTIONS.exec(window);
  if (m) return { method: m[1].toUpperCase(), source: "option" };
  if (/\bmethod\s*[:,}]/.test(window)) return { method: "?", source: "dynamic" };
  return { method: "GET", source: "default" };
}

export interface ApiCall {
  line: number;
  /** As written, from /api on (or with /api added for a relative path). */
  path: string;
  segs: string[];
  method: string;
  methodSource: MethodGuess["source"];
  /** Matching routes (strict first, then loose). Empty when the server has none. */
  routes: RouteEntry[];
  /** The code names a method (not a default guess) that the route doesn't export. */
  wrongMethod: boolean;
}

export interface ScanOptions {
  /** Treat literals starting with one of these folders as /api-relative (phone). */
  relativeTopFolders?: readonly string[];
}

/** Every API call named in one source file, matched against the route table. */
export function scanApiCalls(text: string, routes: readonly RouteEntry[], opts: ScanOptions = {}): ApiCall[] {
  // `const BASE = "/api/x"` used as `${BASE}/y` in the same file: read the calls with the
  // base filled in, and don't count the base itself as a call.
  const bases = new Map<string, string>();
  for (const m of text.matchAll(/(?:const|let)\s+(\w+)\s*(?::\s*string)?\s*=\s*(['"`])(\/api[^'"`$]*)\2/g)) {
    if (text.includes(`\${${m[1]}}`)) bases.set(m[1], m[3]);
  }
  if (bases.size) {
    text = text.replace(/\$\{(\w+)\}/g, (whole, name: string) => bases.get(name) ?? whole);
  }
  const baseValues = new Set(bases.values());
  const literals = sourceLiterals(text).filter((lit) => {
    const before = text.slice(Math.max(0, lit.start - 20), lit.start);
    if (/\b(?:from|import|require)\s*\(?\s*$/.test(before)) return false; // a module path
    if (baseValues.has(lit.content) && /=\s*$/.test(before)) return false; // a base above
    return true;
  });
  const top = opts.relativeTopFolders ?? [];
  const relative = top.length
    ? new RegExp(`^(\\u0000?)/(${top.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(/|$|\\?|\\u0000)`)
    : null;

  const found: { lit: ApiLiteral; path: string }[] = [];
  for (const lit of literals) {
    // A prefix for startsWith() checks ("/api/auth/"), not a call.
    if (lit.content.endsWith("/") && lit.content.length > 1) continue;
    const m = /(^|[^\w])\/api(\/|$)/.exec(lit.content);
    if (m) {
      const at = lit.content.indexOf("/api", m.index);
      const prefix = lit.content.slice(0, at);
      if (/^https?:\/\/(?!localhost|127\.)/.test(prefix)) continue; // another host
      found.push({ lit, path: lit.content.slice(at) });
      continue;
    }
    const r = relative?.exec(lit.content);
    if (r) found.push({ lit, path: `/api${lit.content.slice(r[1].length)}` });
  }

  return found
    .map(({ lit, path }, k) => {
      const segs = apiPathSegments(path);
      const strict = matchRoutes(routes, segs);
      const matched = strict.length ? strict : matchRoutes(routes, segs, true);
      const { method, source } = guessMethod(text, lit, found[k + 1]?.lit.start);
      const methods = new Set(matched.flatMap((r) => r.methods));
      const explicit = source === "call" || source === "argument" || source === "option";
      return {
        line: text.slice(0, lit.start).split("\n").length,
        path: path.replace(/\u0000/g, "${…}"),
        segs,
        method,
        methodSource: source,
        routes: matched,
        wrongMethod: matched.length > 0 && explicit && !methods.has(method),
      };
    })
    .filter((call) => call.segs.length > 0);
}

/** Exported handler names of a route.ts source. */
export function routeMethods(source: string): string[] {
  const methods = new Set<string>();
  const re = /export\s+(?:async\s+)?(?:function|const|let)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;
  for (const m of source.matchAll(re)) methods.add(m[1]);
  for (const m of source.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim();
      if (name && /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(name)) methods.add(name);
    }
  }
  return [...methods].sort();
}

/** Route folder segments of a route file path relative to app/api ("(group)" folders dropped). */
export function routeSegments(relativeRouteFile: string): string[] {
  return relativeRouteFile
    .split(/[\\/]/)
    .slice(0, -1)
    .filter((seg) => seg && !/^\(.*\)$/.test(seg));
}
