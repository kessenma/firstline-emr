// packages/shared/src/legal-content/markdown.ts
//
// Admins write legal documents in a small Markdown subset; the apps render the
// LegalDocument shape (types.ts). No HTML is stored or rendered anywhere, so
// there is nothing to sanitize (plan D5).
//
// Supported:
//   # Title                 document title (first one only)
//   text before the first ## heading is the intro
//   ## Section heading      starts a section
//   blank-line separated paragraphs (single line breaks are kept)
//   - item / * item         list
//   - **Label:** text       labeled list, when every item in the list has a label
// Anything else (tables, links, images, ###) is kept as plain text.

import type { ContentBlock, LegalDocument, LegalSection, ListItemWithLabel } from "./types";

export interface ParseOptions {
  /** Used when the text has no `# Title` line. */
  fallbackTitle: string;
  lastUpdated: string;
  contactEmail: string;
}

const LIST_ITEM = /^\s*[-*]\s+(.*)$/;
const LABELED = /^\*\*(.+?)\*\*\s*(.*)$/;

/** Remove inline emphasis markers the renderers would otherwise show literally. */
export function stripInlineMarkup(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1$2");
}

function toBlocks(lines: string[]): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];

  const flushParagraph = () => {
    const text = paragraph.map((l) => l.trim()).join("\n").trim();
    if (text) blocks.push({ type: "paragraph", text: stripInlineMarkup(text) });
    paragraph = [];
  };
  const flushList = () => {
    if (list.length === 0) return;
    const labeled = list.map((item) => item.match(LABELED));
    if (labeled.every((m) => m !== null)) {
      const items: ListItemWithLabel[] = labeled.map((m) => ({
        bold: stripInlineMarkup(m![1].trim()),
        text: stripInlineMarkup(m![2].trim()),
      }));
      blocks.push({ type: "labeledList", items });
    } else {
      blocks.push({ type: "list", items: list.map((i) => stripInlineMarkup(i.trim())) });
    }
    list = [];
  };

  for (const line of lines) {
    const item = line.match(LIST_ITEM);
    if (item) {
      flushParagraph();
      list.push(item[1]);
    } else if (line.trim() === "") {
      flushParagraph();
      flushList();
    } else if (list.length > 0 && /^\s{2,}\S/.test(line)) {
      // Indented continuation of the previous list item.
      list[list.length - 1] += " " + line.trim();
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return blocks;
}

/** Blocks as plain text, for an intro (which the renderers show as one paragraph). */
function blocksToText(blocks: ContentBlock[]): string {
  return blocks
    .map((b) => {
      if (b.type === "paragraph") return b.text;
      if (b.type === "list") return b.items.map((i) => `• ${i}`).join("\n");
      return b.items.map((i) => `• ${i.bold} ${i.text}`).join("\n");
    })
    .join("\n\n");
}

export function parseLegalMarkdown(markdown: string, options: ParseOptions): LegalDocument {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  let title: string | null = null;
  const introLines: string[] = [];
  const sections: { title: string; lines: string[] }[] = [];

  for (const line of lines) {
    const h1 = line.match(/^#\s+(.+?)\s*#*\s*$/);
    const h2 = line.match(/^##\s+(.+?)\s*#*\s*$/);
    if (h1 && title === null && sections.length === 0) {
      title = stripInlineMarkup(h1[1]);
    } else if (h2) {
      sections.push({ title: stripInlineMarkup(h2[1]), lines: [] });
    } else if (sections.length > 0) {
      sections[sections.length - 1].lines.push(line);
    } else {
      introLines.push(line);
    }
  }

  const introBlocks = toBlocks(introLines);
  const parsedSections: LegalSection[] = sections.map((s) => ({
    title: s.title,
    content: toBlocks(s.lines),
  }));

  return {
    title: title ?? options.fallbackTitle,
    lastUpdated: options.lastUpdated,
    ...(introBlocks.length > 0 ? { intro: blocksToText(introBlocks) } : {}),
    sections: parsedSections,
    contactEmail: options.contactEmail,
  };
}

/** The reverse, for turning the built-in documents into editable drafts. */
export function legalDocumentToMarkdown(doc: LegalDocument): string {
  const out: string[] = [`# ${doc.title}`, ""];
  if (doc.intro) out.push(doc.intro, "");
  for (const section of doc.sections) {
    out.push(`## ${section.title}`, "");
    for (const block of section.content) {
      if (block.type === "paragraph") out.push(block.text, "");
      else if (block.type === "list") out.push(...block.items.map((i) => `- ${i}`), "");
      else out.push(...block.items.map((i) => `- **${i.bold}** ${i.text}`), "");
    }
  }
  return out.join("\n").trimEnd() + "\n";
}
