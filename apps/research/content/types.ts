// What every article exports as `meta` (see README.md, "Adding an article").

export type ReadLength = 'Short read' | 'Long read';

export interface ArticleMeta {
  /** The URL path: research.firstline.care/<slug>/ */
  slug: string;
  title: string;
  /** Under the title on the article and on its card. HTML-free, one short paragraph. */
  standfirst: string;
  /** For search results and link previews; keep it under ~160 characters. */
  description: string;
  length: ReadLength;
  /** A topic id from `topics` in content/articles.ts. */
  topic: string;
  author: string;
  /** "YYYY-MM": shown as "December 2026". */
  published: string;
  /** "YYYY-MM-DD": set it to the day of each real revision. */
  updated: string;
}

export interface Topic {
  id: string;
  title: string;
  /** One line under the topic's heading on the index. */
  lead: string;
}
