// Every article and topic on research.firstline.care. A new article: write its .mdx file
// (with `export const meta`), import it here and add it to `articles` (README.md has the steps).
// The index, the article routes, the sitemap and the RSS feed all read this list.

import type { ComponentType } from 'react';
import type { ArticleMeta, Topic } from './types';
import ChoosingPowersync, { meta as choosingPowersync } from './choosing-powersync.mdx';
import MedgemmaVsFalconArabic, { meta as medgemmaVsFalconArabic } from './medgemma-vs-falcon-arabic.mdx';
import WhyMedgemmaServerGemmaPhone, { meta as whyMedgemmaServerGemmaPhone } from './why-medgemma-server-gemma-phone.mdx';

export interface Article extends ArticleMeta {
  Body: ComponentType;
}

/** Index sections, in page order. A topic shows only once it has an article. */
export const topics: Topic[] = [
  {
    id: 'medgemma',
    title: 'MedGemma',
    lead: "Google's small medical model, tested on the jobs Firstline might give it before any of them ship.",
  },
  {
    id: 'offline-sync',
    title: 'Offline sync',
    lead: "How Firstline keeps charts on the phone when there's no signal, and what it took to get there.",
  },
];

export const articles: Article[] = [
  { ...whyMedgemmaServerGemmaPhone, Body: WhyMedgemmaServerGemmaPhone },
  { ...medgemmaVsFalconArabic, Body: MedgemmaVsFalconArabic },
  { ...choosingPowersync, Body: ChoosingPowersync },
];

/** Newest first, by `updated`. */
export function newestFirst(list: Article[] = articles): Article[] {
  return [...list].sort((a, b) => b.updated.localeCompare(a.updated));
}

export function articleBySlug(slug: string): Article | undefined {
  return articles.find((a) => a.slug === slug);
}

/** Topics that have at least one article, each with its articles newest first. */
export function topicsWithArticles(): (Topic & { articles: Article[] })[] {
  return topics
    .map((t) => ({ ...t, articles: newestFirst(articles.filter((a) => a.topic === t.id)) }))
    .filter((t) => t.articles.length > 0);
}
