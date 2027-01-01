/**
 * Server-only: every `##` section that carries `<Tags of="…" />`, with its heading and anchor.
 * Anchors come from the page's own table of contents (Fumadocs), so custom ids like
 * `## Asked for [#asked-for]` link right.
 */
import { source } from "./source";
import { parseTags, type TagId } from "./tags";

export type TaggedSection = {
  page: string;
  pageUrl: string;
  heading: string;
  url: string;
  tags: TagId[];
  /** The plain line a voice-tagged section carries for the Voice features page. */
  voice?: string;
};

type Page = ReturnType<typeof source.getPages>[number];

const plain = (md: string) =>
  md
    .replace(/\s*\[#[^\]]+\]\s*$/, "") // custom heading id
    .replace(/<[^>]+\/>/g, "") // <Beta /> and other inline components
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .trim();

/** `##` headings in source order, each with the tags written under it (if any). */
export function h2Sections(raw: string): { heading: string; tags?: TagId[]; voice?: string }[] {
  const out: { heading: string; tags?: TagId[]; voice?: string }[] = [];
  let fence = false;
  let frontmatter = raw.startsWith("---");
  const lines = raw.split("\n");
  for (let i = frontmatter ? 1 : 0; i < lines.length; i++) {
    const line = lines[i];
    if (frontmatter) {
      if (line.trim() === "---") frontmatter = false;
      continue;
    }
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) continue;
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) {
      out.push({ heading: plain(h[1]) });
      continue;
    }
    const t = line.match(/<Tags\s+of="([^"]*)"/);
    if (t && out.length && !out[out.length - 1].tags) {
      out[out.length - 1].tags = parseTags(t[1]);
      const v = line.match(/\bvoice="([^"]*)"/);
      if (v) out[out.length - 1].voice = v[1];
    }
  }
  return out;
}

export async function sectionsOf(page: Page): Promise<TaggedSection[]> {
  const raw = await page.data.getText("raw");
  if (!raw.includes("<Tags")) return [];
  const sections = h2Sections(raw);
  const toc = page.data.toc.filter((t) => t.depth === 2);
  const pageUrl = page.url.endsWith("/") ? page.url : `${page.url}/`;
  return sections.flatMap((s, i) => {
    if (!s.tags) return [];
    const byTitle = toc.find((t) => typeof t.title === "string" && plain(t.title) === s.heading);
    const anchor = toc.length === sections.length ? toc[i].url : (byTitle?.url ?? "");
    return [
      { page: page.data.title ?? page.url, pageUrl, heading: s.heading, url: `${pageUrl}${anchor}`, tags: s.tags, voice: s.voice },
    ];
  });
}

/** Every tagged section on the site, in sidebar order. */
export async function allSections(): Promise<TaggedSection[]> {
  const pages = source.getPages();
  const lists = await Promise.all(pages.map(sectionsOf));
  return lists.flat();
}
