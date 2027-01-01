#!/usr/bin/env node
// Checks the <Tags of="…" /> badges (lib/tags.ts) and prints how many sections carry each tag.
//
//   pnpm --filter docs tags            # problems + counts
//   pnpm --filter docs tags -- --list  # every tagged section and its tags
//
// Rules: known ids; exactly one offline tag; at least one feature type; every `##` section of a
// staff guide (content/docs/clinicians/**) is tagged, except link lists such as "Related".
// Voice tags are optional; a section with one carries a `voice="…"` line for the Voice features
// page (and only such a section), and that line leaves offline behaviour to the offline tag.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const contentDir = join(root, "content/docs");
const src = readFileSync(join(root, "lib/tags.ts"), "utf8");
const block = src.slice(src.indexOf("export const TAGS"), src.indexOf("} satisfies"));
const ids = [...block.matchAll(/^\s+"?([a-z0-9-]+)"?: \{\s*group: "(\w+)"/gm)].map((m) => [m[1], m[2]]);
const group = Object.fromEntries(ids);

const TAGGED_DIRS = ["clinicians/"];
// Headings that only point elsewhere carry no tags.
const UNTAGGED = /^(Related|Read next|Where to go next|More on the app|The pages|Other tracks|What works offline)$/;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".mdx") ? [p] : [];
  });
}

const problems = [];
const rows = [];
for (const file of walk(contentDir)) {
  const rel = relative(contentDir, file);
  const mustTag = TAGGED_DIRS.some((d) => rel.startsWith(d));
  const lines = readFileSync(file, "utf8").split("\n");
  let heading = null;
  let tagged = true;
  let fence = false;
  const close = () => {
    if (mustTag && heading && !tagged && !UNTAGGED.test(heading)) problems.push(`${rel}: "${heading}" has no <Tags>`);
  };
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) continue;
    const h2 = line.match(/^##\s+(.+)/);
    if (h2) {
      close();
      heading = h2[1].trim();
      tagged = false;
      continue;
    }
    const t = line.match(/<Tags\s+of="([^"]*)"/);
    if (!t) continue;
    if (!heading) {
      problems.push(`${rel}: <Tags> above the first ## heading`);
      continue;
    }
    if (tagged) problems.push(`${rel}: "${heading}" has two <Tags> lines`);
    tagged = true;
    const list = t[1].split(/\s+/).filter(Boolean);
    for (const id of list) if (!group[id]) problems.push(`${rel}: "${heading}": unknown tag ${id}`);
    const voiceLine = line.match(/\bvoice="([^"]*)"/)?.[1];
    const voiceTags = list.filter((id) => group[id] === "voice");
    if (voiceTags.length && !voiceLine?.trim())
      problems.push(`${rel}: "${heading}": has a voice tag, so it needs a voice="…" line for the Voice features page`);
    if (voiceLine !== undefined && !voiceTags.length)
      problems.push(`${rel}: "${heading}": voice="…" line without a voice tag`);
    if (voiceLine && /offline|connection|signal/i.test(voiceLine))
      problems.push(`${rel}: "${heading}": the voice line mentions offline use; the offline tag says that`);
    const offline = list.filter((id) => group[id] === "offline");
    if (offline.length !== 1)
      problems.push(`${rel}: "${heading}": needs exactly one offline tag (has ${offline.join(", ") || "none"})`);
    if (!list.some((id) => group[id] === "type")) problems.push(`${rel}: "${heading}": needs a feature type`);
    rows.push({ page: rel, heading, tags: list });
  }
  close();
}

if (process.argv.includes("--list")) {
  for (const r of rows) console.log(`${r.page.padEnd(48)} ${r.heading.slice(0, 44).padEnd(45)} ${r.tags.join(" ")}`);
} else {
  const count = {};
  for (const r of rows) for (const t of r.tags) count[t] = (count[t] ?? 0) + 1;
  console.log(`${rows.length} tagged sections`);
  for (const [id, g] of ids) console.log(`  ${g.padEnd(8)} ${id.padEnd(14)} ${count[id] ?? 0}`);
}
if (problems.length) {
  console.error("\n" + problems.join("\n"));
  process.exit(1);
}
