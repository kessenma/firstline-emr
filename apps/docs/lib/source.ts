import { llms, loader } from "fumadocs-core/source";
import { docsRoute } from "./shared";
import { codeRefsToMarkdown } from "./code-refs-markdown";
import { getModules, moduleTitle, modulesFrontmatterErrors } from "./modules";
import { defineCollections, defineDocs } from "fumadocs-mdx/macro";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";

const docs = defineDocs({
  dir: "content/docs",
  docs: {
    // loose: keeps the code map (`keyFiles`, `code`) and `modules` in page.data.
    // scripts/code-refs.mjs checks the code map's shape and paths (lib/code-map.mjs documents
    // the format); the refinement fails the build on a module key lib/modules.ts doesn't know.
    schema: pageSchema.loose().superRefine((data, ctx) => {
      for (const message of modulesFrontmatterErrors((data as { modules?: unknown }).modules))
        ctx.addIssue({ code: "custom", path: ["modules"], message });
    }),
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
  meta: {
    schema: metaSchema,
  },
});

/**
 * Page histories: content/history/<page path>.md, shown at /<page>/history/.
 * Plain Markdown, not in the sidebar or search. Lines look like "- 2026-08-12: What changed."
 */
export const history = defineCollections({
  type: "doc",
  dir: "content/history",
});

/** The history entry for a docs page's slugs, if it has one. */
export function getHistory(slugs: string[]) {
  const base = slugs.length ? slugs.join("/") : "index";
  return history.get(`${base}.md`) ?? history.get(`${base}/index.md`);
}

/** Code map lists from a page's frontmatter (see lib/code-map.mjs). */
export function getCodeMap(data: unknown): { keyFiles: string[]; code: string[] } {
  const d = data as { keyFiles?: unknown; code?: unknown };
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return { keyFiles: list(d.keyFiles), code: list(d.code) };
}

/** The code map as Markdown for the copies agents read (Copy Markdown, llms-full.txt). */
function codeMapMarkdown(data: unknown, slugs: string[]) {
  const { keyFiles, code } = getCodeMap(data);
  const rest = code.filter((c) => !keyFiles.includes(c.replace(/\/+$/, "")));
  if (!keyFiles.length && !rest.length) return "";
  const line = (p: string) => `- \`${p}\``;
  const hist = getHistory(slugs) ? `\nHistory: /${slugs.join("/")}/history/\n` : "";
  return `\n\n## For developers\n\nStart here:\n${keyFiles.map(line).join("\n")}\n\nAlso:\n${rest.map(line).join("\n")}\n${hist}`;
}

/** The page's module tags as one line for the Markdown copies, e.g. "Module: Surgery and theatre". */
function modulesMarkdown(data: unknown) {
  const titles = getModules(data).map(moduleTitle);
  return titles.length ? `${titles.length > 1 ? "Modules" : "Module"}: ${titles.join(", ")}\n\n` : "";
}

// See https://fumadocs.dev/docs/headless/source-api for more info
export const source = loader({
  baseUrl: docsRoute,
  source: docs.toFumadocsSource(),
  plugins: [],
});

export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${page.url})

${modulesMarkdown(page.data)}${codeRefsToMarkdown(await page.data.getText("processed"))}${codeMapMarkdown(page.data, page.slugs)}`,
  // link to the files under `/llms.mdx`
  renderUrl: (item) =>
    /^\/.*\.(md|txt)$/.test(item.url) ? `/llms.mdx${item.url}` : item.url,
});
