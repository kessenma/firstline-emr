import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanRepoPath, extractValues, findRepoRoot } from "./code-refs.mjs";
import { repoFileUrl } from "./shared";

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
        return /\binline\b/.test(attrs.replace(/"[^"]*"|'[^']*'/g, ""))
          ? values.map((v) => `**${v}**`).join(", ")
          : `\n\n${values.map((v) => `- ${v}`).join("\n")}\n\nFrom ${link(repoPath)}\n`;
      })
      .replace(/\n{3,}/g, "\n\n");

  // Leave fenced code blocks (examples of the syntax) untouched.
  return markdown
    .split(/(^(?:`{3,}|~{3,})[^\n]*\n[\s\S]*?^(?:`{3,}|~{3,})[ \t]*$)/m)
    .map((part, i) => (i % 2 === 1 ? part : convert(part)))
    .join("");
}
