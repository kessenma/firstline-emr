import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Byline } from '@/components/Byline';
import { articleBySlug, articles, topics } from '@/content/articles';
import { isoDate } from '@/lib/dates';

// One static page per article in content/articles.ts; any other path is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return articles.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: PageProps<'/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const article = articleBySlug(slug);
  if (!article) return {};
  return {
    title: article.title,
    description: article.description,
    authors: [{ name: article.author }],
    alternates: { canonical: `/${article.slug}/` },
    openGraph: {
      type: 'article',
      title: article.title,
      description: article.description,
      url: `/${article.slug}/`,
      publishedTime: isoDate(article.published),
      modifiedTime: isoDate(article.updated),
      authors: [article.author],
    },
  };
}

export default async function ArticlePage({ params }: PageProps<'/[slug]'>) {
  const { slug } = await params;
  const article = articleBySlug(slug);
  if (!article) notFound();
  const topic = topics.find((t) => t.id === article.topic);
  const { Body } = article;

  return (
    <article className="mx-auto max-w-3xl px-4 pb-8 pt-8 sm:px-6 sm:pt-12">
      <a href="/" className="text-sm text-muted-foreground hover:text-foreground">
        ← All research
      </a>
      <header className="mt-6">
        <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-teal-700 dark:text-teal-300">
          {article.length}
          {topic ? ` · ${topic.title}` : ''}
        </div>
        <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight sm:text-[40px] sm:leading-[1.15]">
          {article.title}
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{article.standfirst}</p>
        <Byline article={article} className="mt-4 text-sm" />
      </header>
      <div className="article mt-8">
        <Body />
      </div>
    </article>
  );
}
