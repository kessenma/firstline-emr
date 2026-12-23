// The code map: which repo files implement what a docs page describes.
//
// Each page lists its files in frontmatter:
//
//   keyFiles:                      # where to start; each gets a "Docs:" comment
//     - apps/web/lib/rx-order-helpers.ts
//   code:                          # everything else worth opening (folders end in "/")
//     - apps/web/app/api/rx-order-qr-code/
//     - apps/web/db/schema/medOrders.ts
//     - docs/features/messaging/   # internal design notes are fine too
//
// The page shows them in a collapsed "For developers" box, grouped by what they are
// (components/code-map.tsx). Key files carry a comment pointing back to the page,
// so an agent opening the file finds the docs:
//
//   // Docs: https://docs.firstline.care/patients/prescription-link/
//
// scripts/code-refs.mjs checks both directions and writes the comments (--write-comments).
// Plain JavaScript, no dependencies: the checker runs with bare `node`.

export const DOCS_ORIGIN = "https://docs.firstline.care";

/** Groups shown in the box, in this order. The first matching test wins. */
export const GROUPS = [
  { id: "notes", label: "Design notes", test: (p) => /^docs\//.test(p) || /\.md$/.test(p) },
  { id: "tests", label: "Tests", test: (p) => /(\.test\.|\.spec\.|__tests__\/|\/tests?\/|\/e2e\/)/.test(p) },
  { id: "api", label: "API routes", test: (p) => p.startsWith("apps/web/app/api/") },
  { id: "schema", label: "Database schema", test: (p) => p.startsWith("apps/web/db/schema/") },
  { id: "migrations", label: "Migrations", test: (p) => p.startsWith("apps/web/db/migrations/") },
  { id: "pages", label: "Web pages", test: (p) => p.startsWith("apps/web/app/") },
  { id: "webui", label: "Web views and view models", test: (p) => /^apps\/web\/(components|hooks|stores)\//.test(p) },
  { id: "weblib", label: "Web server code", test: (p) => /^apps\/web\//.test(p) },
  { id: "mobile", label: "Mobile app", test: (p) => p.startsWith("apps/mobile/") },
  { id: "shared", label: "Shared package", test: (p) => p.startsWith("packages/") },
  { id: "bot", label: "Telegram bot and notifications", test: (p) => p.startsWith("apps/notifications-server/") },
  { id: "sync", label: "Offline sync", test: (p) => p.startsWith("apps/powersync-server/") },
  { id: "cli", label: "Command line", test: (p) => p.startsWith("apps/cli/") },
  { id: "services", label: "Other services", test: (p) => p.startsWith("apps/") },
  { id: "deploy", label: "Deploy and scripts", test: (p) => /^(docker-compose[^/]*|Dockerfile[^/]*|scripts\/|\.github\/|patches\/)/.test(p) },
  { id: "other", label: "Other", test: () => true },
];

export function groupOf(repoPath) {
  return GROUPS.find((g) => g.test(repoPath)) ?? GROUPS[GROUPS.length - 1];
}

/**
 * Reads `keyFiles` and `code` from a page's frontmatter (a small YAML subset:
 * block lists of plain or quoted strings, or `[a, b]` flow lists). Returns
 * { keyFiles: [{path, line}], code: [{path, line}], errors: [{line, message}] }.
 */
export function readCodeMap(text) {
  const out = { keyFiles: [], code: [], errors: [] };
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return out;
  let key = null;
  for (let i = 1; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.trim() === "---") break;
    const top = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(raw);
    if (top) {
      key = top[1] === "keyFiles" || top[1] === "code" ? top[1] : null;
      const rest = stripComment(top[2]).trim();
      if (key && rest) {
        if (rest.startsWith("[") && rest.endsWith("]")) {
          for (const item of rest.slice(1, -1).split(","))
            if (item.trim()) out[key].push({ path: unquote(item), line: i + 1 });
        } else {
          out.errors.push({ line: i + 1, message: `${key}: write one path per line as a "- path" list` });
        }
      }
      continue;
    }
    if (!key) continue;
    const item = /^\s+-\s+(.*)$/.exec(raw);
    if (item) {
      const value = unquote(stripComment(item[1]));
      if (value) out[key].push({ path: value, line: i + 1 });
    } else if (raw.trim() && !raw.trim().startsWith("#")) {
      key = null;
    }
  }
  return out;
}

function stripComment(s) {
  // YAML comments start at " #" outside quotes; paths never contain " #".
  const q = s.trim()[0];
  if (q === '"' || q === "'") return s;
  const i = s.search(/\s#/);
  return i === -1 ? s : s.slice(0, i);
}

function unquote(s) {
  const t = s.trim();
  return /^(["']).*\1$/.test(t) ? t.slice(1, -1) : t;
}

/** Docs URL of a page file under content/docs ("patients/prescription-link.mdx" -> ".../patients/prescription-link/"). */
export function pageUrlFromContentPath(contentRelPath) {
  let slug = contentRelPath.replace(/\.mdx?$/, "").replace(/(^|\/)index$/, "");
  return `${DOCS_ORIGIN}/${slug ? `${slug}/` : ""}`;
}

// ── "Docs:" comments in code files ─────────────────────────────────────────

const LINE_COMMENT = {
  "//": /\.(c|m)?(t|j)sx?$|\.(go|swift|kt|kts|java|rs|c|h|cpp|scss|css)$/i,
  "#": /(\.(py|sh|bash|zsh|ya?ml|toml|rb|conf|env|example)$)|(^|\/)(Dockerfile[^/]*|Caddyfile|Makefile|\.dockerignore)$/i,
  "--": /\.sql$/i,
};

/** Comment marker for a file, or null if it can't carry a "Docs:" comment. */
export function commentMarker(repoPath) {
  if (/\.(json|md|mdx|lock|png|jpe?g|svg|webp|gif|ico|woff2?)$/i.test(repoPath)) return null;
  // Applied migrations are never edited (Drizzle records them by hash).
  if (repoPath.startsWith("apps/web/db/migrations/")) return null;
  for (const [marker, re] of Object.entries(LINE_COMMENT)) if (re.test(repoPath)) return marker;
  return null;
}

/** Matches a docs comment line and captures the URLs: `// Docs: https://docs.firstline.care/a/ https://…/b/` */
export const DOCS_COMMENT = /^\s*(?:\/\/|#|--|\/\*|\*)\s*Docs:\s+((?:https:\/\/docs\.firstline\.care\/\S*\s*)+?)\s*(?:\*\/)?\s*$/;

export function docsCommentLine(marker, urls) {
  return `${marker} Docs: ${urls.join(" ")}`;
}

/**
 * Returns the file content with exactly one docs comment listing `urls`
 * (sorted), placed at the top (after a shebang or Dockerfile parser directives). `urls` empty removes it.
 */
export function withDocsComment(content, marker, urls) {
  const lines = content.split("\n");
  const existing = lines.findIndex((l, i) => i < 15 && DOCS_COMMENT.test(l));
  if (existing !== -1) lines.splice(existing, 1);
  if (urls.length) {
    // after a shebang and Dockerfile parser directives (# syntax=..., # escape=...), which must stay first
    let at = 0;
    while (at < lines.length && (/^#!/.test(lines[at]) || /^#\s*(syntax|escape|check)\s*=/i.test(lines[at]))) at++;
    lines.splice(at, 0, docsCommentLine(marker, [...urls].sort()));
  }
  return lines.join("\n");
}

/** URLs in a file's docs comment (top 15 lines), or []. */
export function readDocsComment(content) {
  const lines = content.split("\n", 15);
  for (const l of lines) {
    const m = DOCS_COMMENT.exec(l);
    if (m) return m[1].trim().split(/\s+/);
  }
  return [];
}
