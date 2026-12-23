#!/usr/bin/env node
/**
 * Checks every place a docs page points at code in the repository:
 *
 *   <Source path="apps/web/lib/dal.ts" />                    link to a file (folders end in "/")
 *   <include cwd>../../docker-compose.web.yml#caddy</include> code pulled into the page (Fumadocs)
 *   <RepoValues path="..." name="EXPORT_NAME" />             a list read from the code
 *   frontmatter `keyFiles:` / `code:` lists                    the page's code map ("For developers" box)
 *   `// Docs: https://docs.firstline.care/<page>/` comments    in each key file, pointing back to the page
 *   content/history/<page>.md                                  a page's history (lines "- YYYY-MM-DD: ...")
 *
 * Usage (from apps/docs, or `pnpm --filter docs refs`):
 *   node scripts/code-refs.mjs                 fail if any referenced file, folder, region or export is gone
 *   node scripts/code-refs.mjs --list [prefix] which pages reference which files (before a refactor)
 *   node scripts/code-refs.mjs --since <ref>   flag pages whose referenced files changed since <ref>
 *                                              (`main`, or a range like `abc123..def456`); never fails
 *   node scripts/code-refs.mjs --copy-to <dir> also copy the files the build reads (include,
 *                                              RepoValues) into <dir> at the same paths (Dockerfile)
 *   node scripts/code-refs.mjs --write-comments add/update/remove the "Docs:" comments in code files
 *                                              to match every page's keyFiles
 *   node scripts/code-refs.mjs --pages <file>  which docs pages cover a repo file (key file, listed,
 *                                              or inside a listed folder)
 *   node scripts/code-refs.mjs --history-draft <page>  candidate history lines for a page (e.g.
 *                                              patients/prescription-link) from feat/fix commits
 *                                              touching its code map; pick the big ones by hand
 *
 * Plain Node, no dependencies, so it runs in CI and in the Dockerfile before installing anything.
 * Set DOCS_CODE_REFS_SKIP=1 to skip (the Dockerfile's build stage, which only has the copied files).
 */

import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  cleanRepoPath,
  extractValues,
  findRepoRoot,
  hasRegion,
} from "../lib/code-refs.mjs";
import {
  commentMarker,
  pageUrlFromContentPath,
  readCodeMap,
  readDocsComment,
  withDocsComment,
} from "../lib/code-map.mjs";

const docsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const contentDir = path.join(docsDir, "content");
const repoRoot = findRepoRoot(docsDir);
const inCI = process.env.GITHUB_ACTIONS === "true";
const rel = (abs) => path.relative(repoRoot, abs).split(path.sep).join("/");

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1
    ? undefined
    : args[i + 1] && !args[i + 1].startsWith("--")
      ? args[i + 1]
      : "";
};

if (process.env.DOCS_CODE_REFS_SKIP === "1") {
  console.log(
    "code-refs: skipped (DOCS_CODE_REFS_SKIP=1; checked in an earlier build stage)",
  );
  process.exit(0);
}

// ── Collect ──────────────────────────────────────────────────────────────────

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (/\.mdx?$/.test(entry.name)) yield full;
  }
}

/** Blank out fenced code blocks and inline code (keeping line numbers), so examples aren't checked. */
function maskCode(text) {
  let fence = null;
  return text
    .split("\n")
    .map((line) => {
      const m = /^\s*(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (m && m[1][0] === fence[0] && m[1].length >= fence.length)
          fence = null;
        return "";
      }
      if (m) {
        fence = m[1];
        return "";
      }
      return line.replace(/`[^`]*`/g, (s) => " ".repeat(s.length));
    })
    .join("\n");
}

function parseAttrs(src) {
  const attrs = {};
  const re =
    /([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(["'`])((?:(?!\4).)*)\4\s*\}|\{([^}]*)\}))?/g;
  for (const m of src.matchAll(re))
    attrs[m[1]] = m[2] ?? m[3] ?? m[5] ?? m[6] ?? true;
  return attrs;
}

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

const refs = [];
const docsContentDir = path.join(contentDir, "docs");
const historyDir = path.join(contentDir, "history");
/** docs URL -> { page, keyFiles: [path], code: [{path,isDir}] } for every docs page */
const pagesByUrl = new Map();
for (const pageFile of walk(contentDir)) {
  const rawText = readFileSync(pageFile, "utf8");
  const text = maskCode(rawText);
  const page = rel(pageFile);

  if (pageFile.startsWith(docsContentDir + path.sep)) {
    const url = pageUrlFromContentPath(path.relative(docsContentDir, pageFile).split(path.sep).join("/"));
    const map = readCodeMap(rawText);
    const entry = { page, url, keyFiles: [], code: [] };
    pagesByUrl.set(url, entry);
    for (const e of map.errors) refs.push({ page, line: e.line, kind: "frontmatter", error: e.message });
    for (const which of ["keyFiles", "code"]) {
      for (const item of map[which]) {
        const isDir = item.path.trim().endsWith("/");
        const repoPath = cleanRepoPath(item.path).replace(/\/+$/, "");
        const ref = { page, line: item.line, kind: which, path: repoPath, isDir, url };
        refs.push(ref);
        if (which === "keyFiles") entry.keyFiles.push(repoPath);
        entry.code.push({ path: repoPath, isDir });
      }
    }
  }

  for (const m of text.matchAll(/<(Source|RepoValues)\b([^>]*?)\/?>/g)) {
    const attrs = parseAttrs(m[2]);
    const at = { page, line: lineOf(text, m.index) };
    if (typeof attrs.path !== "string") {
      refs.push({
        ...at,
        kind: m[1],
        error: `<${m[1]}> needs a path="..." attribute`,
      });
      continue;
    }
    const isDir = attrs.path.trim().endsWith("/");
    const repoPath = cleanRepoPath(attrs.path).replace(/\/+$/, "");
    if (m[1] === "Source")
      refs.push({ ...at, kind: "Source", path: repoPath, isDir });
    else
      refs.push({
        ...at,
        kind: "RepoValues",
        path: repoPath,
        name: attrs.name,
        needsContent: true,
      });
  }

  for (const m of text.matchAll(/<include\b([^>]*)>([\s\S]*?)<\/include>/g)) {
    const attrs = parseAttrs(m[1]);
    const spec = m[2].trim();
    const hash = spec.lastIndexOf("#");
    const file = hash === -1 ? spec : spec.slice(0, hash);
    const region = hash === -1 ? undefined : spec.slice(hash + 1);
    const abs = path.resolve(
      "cwd" in attrs ? docsDir : path.dirname(pageFile),
      file,
    );
    refs.push({
      page,
      line: lineOf(text, m.index),
      kind: "include",
      path: rel(abs),
      region,
      outsideRepo: rel(abs).startsWith(".."),
      needsContent: true,
    });
  }
}

// ── Check ────────────────────────────────────────────────────────────────────

function problem(ref) {
  if (ref.error) return ref.error;
  if (ref.outsideRepo)
    return `<include> points outside the repository: ${ref.path}`;
  let stat;
  try {
    stat = statSync(path.join(repoRoot, ref.path));
  } catch {
    return `${ref.path} doesn't exist (moved or deleted?)`;
  }
  if (ref.kind === "keyFiles") {
    if (ref.isDir || stat.isDirectory())
      return `keyFiles: ${ref.path} is a folder; key files are single files (list folders under code:)`;
    if (ref.path.startsWith("apps/docs/"))
      return `keyFiles: ${ref.path} is part of the docs app; list it under code: instead`;
    if (!commentMarker(ref.path))
      return `keyFiles: ${ref.path} can't carry a "Docs:" comment (JSON, Markdown or a migration); list it under code: instead`;
    return null;
  }
  if (ref.kind === "Source" || ref.kind === "code") {
    if (ref.isDir && !stat.isDirectory())
      return `${ref.path}/ is a file, not a folder: drop the trailing "/"`;
    if (!ref.isDir && stat.isDirectory())
      return `${ref.path} is a folder: end the path with "/"`;
    return null;
  }
  if (!stat.isFile()) return `${ref.path} is a folder, not a file`;
  const content = readFileSync(path.join(repoRoot, ref.path), "utf8");
  if (
    ref.kind === "include" &&
    ref.region &&
    !/\.mdx?$/.test(ref.path) &&
    !hasRegion(content, ref.region)
  ) {
    return `${ref.path} has no "#region ${ref.region}" marker`;
  }
  if (ref.kind === "RepoValues") {
    if (typeof ref.name !== "string")
      return '<RepoValues> needs a name="..." attribute';
    if (!extractValues(content, ref.name)?.length)
      return `${ref.path} has no exported list "${ref.name}"`;
  }
  return null;
}

const pages = new Set(refs.map((r) => r.page));
const problems = refs.map((r) => [r, problem(r)]).filter(([, p]) => p);

// ── "Docs:" comments in key files (both directions) ──────────────────────────

/** key file -> sorted docs URLs whose page lists it under keyFiles */
const expectedComments = new Map();
for (const entry of pagesByUrl.values())
  for (const f of entry.keyFiles)
    expectedComments.set(f, [...new Set([...(expectedComments.get(f) ?? []), entry.url])].sort());

const SKIP_DIRS = new Set(["node_modules", ".git", ".next", "out", "dist", "build", ".turbo", "Pods", ".expo", "coverage", "vendor"]);
function* walkRepo(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walkRepo(full);
    else if (entry.isFile()) yield full;
  }
}
/** every code file that has a docs comment today -> its URLs */
const actualComments = new Map();
for (const abs of walkRepo(repoRoot)) {
  const repoPath = rel(abs);
  if (repoPath.startsWith("apps/docs/") || !commentMarker(repoPath)) continue;
  let head;
  try {
    head = readFileSync(abs, "utf8").slice(0, 4000);
  } catch {
    continue;
  }
  if (!head.includes("Docs:")) continue;
  const urls = readDocsComment(head);
  if (urls.length) actualComments.set(repoPath, urls.sort());
}

const commentProblems = [];
const brokenPaths = new Set(problems.map(([r]) => r.path));
for (const [file, urls] of expectedComments) {
  if (brokenPaths.has(file)) continue;
  const have = actualComments.get(file) ?? [];
  if (have.join(" ") !== urls.join(" "))
    commentProblems.push({ file, want: urls, have });
}
for (const [file, urls] of actualComments) {
  if (expectedComments.has(file)) continue;
  commentProblems.push({ file, want: [], have: urls });
}

if (args.includes("--write-comments")) {
  for (const p of commentProblems) {
    const abs = path.join(repoRoot, p.file);
    const before = readFileSync(abs, "utf8");
    writeFileSync(abs, withDocsComment(before, commentMarker(p.file), p.want));
    console.log(`${p.want.length ? (p.have.length ? "updated" : "added  ") : "removed"}  ${p.file}`);
  }
  console.log(`code-refs: ${commentProblems.length} "Docs:" comment(s) written.`);
  commentProblems.length = 0;
}

for (const p of commentProblems) {
  const stray = p.have.filter((u) => !pagesByUrl.has(u));
  const why = p.want.length === 0
    ? stray.length
      ? `points to ${stray.join(", ")}, which isn't a docs page`
      : `has a "Docs:" comment but no page lists it under keyFiles`
    : p.have.length === 0
      ? `is a key file of ${p.want.join(", ")} but has no "Docs:" comment`
      : `"Docs:" comment says ${p.have.join(" ")}, pages say ${p.want.join(" ")}`;
  problems.push([{ page: p.file, line: 1, kind: "comment" }, `${p.file} ${why} (fix: pnpm --filter docs refs --write-comments)`]);
}

// ── History pages ────────────────────────────────────────────────────────────

const HISTORY_LINE = /^- (\d{4}-\d{2}-\d{2}): \S/;
if (existsSync(historyDir)) {
  for (const file of walk(historyDir)) {
    const relPath = path.relative(historyDir, file).split(path.sep).join("/");
    const url = pageUrlFromContentPath(relPath);
    const at = { page: rel(file), kind: "history" };
    if (!pagesByUrl.has(url)) {
      problems.push([{ ...at, line: 1 }, `history for ${url}, but there is no such docs page (renamed? move the file too)`]);
      continue;
    }
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (line.startsWith("- ") && !HISTORY_LINE.test(line))
        problems.push([{ ...at, line: i + 1 }, 'history lines look like "- 2026-08-12: What changed, in one sentence."']);
    });
  }
}

// ── Which pages cover a file ─────────────────────────────────────────────────

const pagesFor = flag("--pages");
if (pagesFor !== undefined) {
  const target = cleanRepoPath(pagesFor).replace(/\/+$/, "");
  let hits = 0;
  for (const entry of pagesByUrl.values()) {
    const how = entry.keyFiles.includes(target)
      ? "key file"
      : entry.code.find((c) => c.path === target)
        ? "listed"
        : entry.code.find((c) => c.isDir && target.startsWith(`${c.path}/`))
          ? `inside ${entry.code.find((c) => c.isDir && target.startsWith(`${c.path}/`)).path}/`
          : null;
    if (how) {
      hits++;
      console.log(`${entry.url}  (${how})  ${entry.page}`);
    }
  }
  if (!hits) console.log(`No docs page lists ${target}. If it's part of a documented feature, add it to that page's code: list.`);
}

// ── Draft history lines from git ─────────────────────────────────────────────

const historyFor = flag("--history-draft");
if (historyFor !== undefined) {
  const url = pageUrlFromContentPath(historyFor.replace(/^\/+|\/+$/g, "") + ".mdx");
  const entry = pagesByUrl.get(url);
  if (!entry) {
    console.error(`No docs page at ${url}`);
    process.exit(1);
  }
  const paths = entry.code.map((c) => c.path).filter((p) => !p.startsWith("docs/"));
  if (!paths.length) {
    console.error(`${entry.page} has no code map yet (keyFiles/code in its frontmatter).`);
    process.exit(1);
  }
  const sinceArg = flag("--after");
  const log = execFileSync(
    "git",
    ["log", "--no-merges", "--date=short", "--format=%h%x09%ad%x09%s", ...(sinceArg ? [`--after=${sinceArg}`] : []), "--", ...paths],
    { cwd: repoRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const big = /^(feat|fix|perf|revert)(\([^)]*\))?!?:|^[a-z]+(\([^)]*\))?!:/;
  for (const line of log.split("\n").filter(Boolean)) {
    const [hash, date, subject] = line.split("\t");
    if (big.test(subject)) console.log(`- ${date}: ${subject.replace(/^[a-z]+(\([^)]*\))?!?:\s*/, "")} (${hash})`);
  }
}

if (args.includes("--list")) {
  const prefix = cleanRepoPath(flag("--list") || "");
  const byPath = new Map();
  for (const r of refs) {
    if (!r.path || !r.path.startsWith(prefix)) continue;
    const key = r.isDir ? `${r.path}/` : r.path;
    byPath.set(key, [...(byPath.get(key) ?? []), r]);
  }
  for (const [p, rs] of [...byPath].sort()) {
    console.log(p);
    for (const r of rs)
      console.log(
        `  ${r.page}:${r.line}  (${r.kind}${r.region ? ` #${r.region}` : ""})`,
      );
  }
  console.log(
    `\n${byPath.size} files/folders referenced from ${pages.size} pages.`,
  );
}

// ── Changed since <ref> (informational) ──────────────────────────────────────

const since = flag("--since");
if (since) {
  const range = since.includes("..") ? since : `${since}...HEAD`;
  let diff = "";
  try {
    diff = execFileSync("git", ["diff", "--name-status", "-M", range], {
      cwd: repoRoot,
      encoding: "utf8",
    });
  } catch (e) {
    console.log(
      `code-refs: couldn't diff ${range} (${e.message.split("\n")[0]}); skipping change notes.`,
    );
  }
  const changes = diff
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [status, a, b] = line.split("\t");
      return { status: status[0], path: a, to: b };
    });
  const verb = {
    M: "changed",
    D: "was deleted",
    R: "was renamed",
    A: "was added",
    C: "was copied",
    T: "changed type",
  };
  let notes = 0;
  let contentNotes = 0; // references the build reads (include, RepoValues): only these need a docs rebuild
  for (const r of refs) {
    if (!r.path || r.page === r.path) continue;
    for (const c of changes) {
      const hit =
        c.path === r.path || (r.isDir && c.path.startsWith(`${r.path}/`));
      if (!hit || c.status === "A") continue;
      const what = `${c.path} ${verb[c.status] ?? "changed"}${c.to ? ` to ${c.to}` : ""}`;
      const msg = `${what}. This page references it (${r.kind}); check the page still matches.`;
      notes++;
      if (r.needsContent) contentNotes++;
      if (inCI)
        console.log(
          `::notice file=${r.page},line=${r.line},title=Docs may need an update::${msg}`,
        );
      else console.log(`• ${r.page}:${r.line}  ${msg}`);
    }
  }
  console.log(
    notes
      ? `${notes} docs reference(s) touch changed code.`
      : "No docs pages reference the changed files.",
  );
  // The deploy workflow rebuilds the docs only when quoted code changed (links don't need a rebuild).
  if (contentNotes) console.log(`${contentNotes} quoted reference(s) read changed code.`);
}

// ── Copy for the Docker build ────────────────────────────────────────────────

const copyTo = flag("--copy-to");
if (copyTo && problems.length === 0) {
  const outDir = path.resolve(copyTo);
  const files = new Set(
    refs
      .filter((r) => r.needsContent && !r.path.startsWith("apps/docs/"))
      .map((r) => r.path),
  );
  for (const f of files) {
    mkdirSync(path.dirname(path.join(outDir, f)), { recursive: true });
    copyFileSync(path.join(repoRoot, f), path.join(outDir, f));
  }
  console.log(
    `code-refs: copied ${files.size} referenced file(s) into ${copyTo}`,
  );
}

// ── Result ───────────────────────────────────────────────────────────────────

if (problems.length) {
  for (const [r, p] of problems) {
    if (inCI)
      console.log(
        `::error file=${r.page},line=${r.line},title=Broken code reference::${p}`,
      );
    else console.error(`✖ ${r.page}:${r.line}  ${p}`);
  }
  if (
    !existsSync(path.join(repoRoot, "README.md")) &&
    existsSync(path.join(repoRoot, "package.json"))
  ) {
    console.error(
      "\nThe repository looks filtered: README.md is missing, which the root .dockerignore removes." +
        " In a Docker build, apps/docs/Dockerfile.dockerignore must be used instead (needs BuildKit," +
        " and the Dockerfile must stay at apps/docs/Dockerfile).",
    );
  }
  console.error(
    `\n${problems.length} broken code reference(s). Update the page(s) above to the code's new location` +
      ` (\`node apps/docs/scripts/code-refs.mjs --list\` shows every reference).`,
  );
  process.exit(1);
}
if (!args.includes("--list")) {
  console.log(
    `✔ code-refs: ${refs.length} code reference(s) in ${pages.size} page(s) all resolve.`,
  );
}
