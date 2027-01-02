import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanRepoPath, extractValues, findRepoRoot } from "./code-refs.mjs";
import { repoFileUrl } from "./shared";
import {
  ANESTHESIA_BETA_NOTE,
  BETA_FEATURES_LINK_TEXT,
  BETA_FEATURES_PATH,
  BETA_LABEL,
  IN_REVIEW_LABEL,
  IN_REVIEW_LINK_TEXT,
  IN_REVIEW_PATH,
} from "./beta";
import { whatsNewMarkdown } from "./whats-new";
import { CAPABILITIES_PATH, parseTags, tagsLine, VOICE_PATH } from "./tags";
import { gitConfig } from "./shared";

function attr(tag: string, name: string) {
  return new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)
    .exec(tag)
    ?.slice(1)
    .find((v) => v !== undefined);
}

/**
 * The Markdown copies of pages ("Copy Markdown", /llms.mdx, llms-full.txt) keep MDX tags as text.
 * Turn the code-reference components into plain Markdown so those copies read well.
 */
export function codeRefsToMarkdown(markdown: string) {
  const link = (rawPath: string, label?: string) => {
    const isDir = rawPath.trim().endsWith("/");
    const repoPath = cleanRepoPath(rawPath).replace(/\/+$/, "");
    return `[${label?.trim() || `\`${repoPath}\``}](${repoFileUrl(repoPath, isDir)})`;
  };
  const convert = (text: string) =>
    text
      .replace(/<Source\b([^>]*?)\/>/g, (m, attrs: string) => {
        const p = attr(attrs, "path");
        return p ? link(p) : m;
      })
      .replace(
        /<Source\b([^>]*?)(?<!\/)>([\s\S]*?)<\/Source>/g,
        (m, attrs: string, label: string) => {
          const p = attr(attrs, "path");
          return p ? link(p, label) : m;
        },
      )
      .replace(/<RepoValues\b([^>]*?)\/>/g, (m, attrs: string) => {
        const p = attr(attrs, "path");
        const name = attr(attrs, "name");
        if (!p || !name) return m;
        const repoPath = cleanRepoPath(p);
        const values =
          extractValues(
            readFileSync(path.join(findRepoRoot(), repoPath), "utf8"),
            name,
          ) ?? [];
        const flags = attrs.replace(/"[^"]*"|'[^']*'/g, "");
        if (/\binline\b/.test(flags))
          return values.map((v) => `**${v}**`).join(", ");
        const list = values.map((v) => `- ${v}`).join("\n");
        return /\bquiet\b/.test(flags)
          ? `\n\n${list}\n`
          : `\n\n${list}\n\nFrom ${link(repoPath)}\n`;
      })
      // Screenshot slots: keep only their description (alt text), as an italic line.
      .replace(
        /<Shot\b([\s\S]*?)(?:\/>|>[\s\S]*?<\/Shot>)/g,
        (_m, attrs: string) => {
          const alt = attr(attrs, "alt");
          return alt ? `*[Screenshot: ${alt}]*` : "";
        },
      )
      .replace(/<\/?Shots>/g, "")
      // Illustrations: the alt text and the caption.
      .replace(/<Illustration\b([\s\S]*?)\/>/g, (_m, attrs: string) => {
        const alt = attr(attrs, "alt");
        const caption = attr(attrs, "caption");
        return alt ? `*[Illustration: ${alt}]*${caption ? ` ${caption}` : ""}` : "";
      })
      // Beta and In review marks (components/beta.tsx): the note with its link, and the badge as a word.
      .replace(
        /<BetaNote\s*\/>/g,
        `> ${ANESTHESIA_BETA_NOTE} [${IN_REVIEW_LINK_TEXT}](${IN_REVIEW_PATH})`,
      )
      .replace(
        /<BetaNote>([\s\S]*?)<\/BetaNote>/g,
        (_m, text: string) =>
          `> ${text.trim().replace(/\s+/g, " ")} [${BETA_FEATURES_LINK_TEXT}](${BETA_FEATURES_PATH})`,
      )
      .replace(/[ \t]*<Beta\s*\/>/g, ` (${BETA_LABEL})`)
      .replace(/[ \t]*<InReview\s*\/>/g, ` (${IN_REVIEW_LABEL})`)
      // What's new (components/whats-new.tsx): the releases as Markdown.
      .replace(/<WhatsNew\s*\/>/g, () => whatsNewMarkdown())
      // Feature tags (components/tags.tsx) as one italic line; the lists they feed as pointers.
      .replace(/<Tags\s+of="([^"]*)"(?:\s+voice="[^"]*")?\s*\/>/g, (_m, of: string) => tagsLine(parseTags(of)))
      .replace(
        /<OfflineCapabilities\s*\/>/g,
        `*[The filterable list of features is on the web page: https://docs.firstline.care${CAPABILITIES_PATH}]*`,
      )
      .replace(
        /<VoiceFeatures\s*\/>/g,
        `*[The list of voice features is on the web page: https://docs.firstline.care${VOICE_PATH}]*`,
      )
      .replace(
        /<Highlights\s*\/>/g,
        `- [Offline capabilities](https://docs.firstline.care${CAPABILITIES_PATH}): what staff can do in the iPhone app without a connection.\n- [Voice features](https://docs.firstline.care${VOICE_PATH}): dictating notes, voice notes, calls and call transcripts.`,
      )
      .replace(
        /<RepoLink\s*\/>/g,
        `[github.com/${gitConfig.user}/${gitConfig.repo}](https://github.com/${gitConfig.user}/${gitConfig.repo})`,
      )
      .replace(/\n{3,}/g, "\n\n");

  // Leave code (fenced blocks and inline spans: examples of the syntax) untouched.
  const convertOutsideInlineCode = (text: string) => {
    const spans: string[] = [];
    const masked = text.replace(/`[^`\n]+`/g, (m) => `\u0000${spans.push(m) - 1}\u0000`);
    return convert(masked).replace(/\u0000(\d+)\u0000/g, (_m, i: string) => spans[Number(i)]);
  };
  return markdown
    .split(/(^(?:`{3,}|~{3,})[^\n]*\n[\s\S]*?^(?:`{3,}|~{3,})[ \t]*$)/m)
    .map((part, i) => (i % 2 === 1 ? part : convertOutsideInlineCode(part)))
    .join("");
}
