import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AboutAuthor } from '@/components/AboutAuthor';
import { ArticleHeader } from '@/components/ArticleHeader';
import { ContentsInline, ContentsSide } from '@/components/Contents';
import { articleBySlug, articles, topics } from '@/content/articles';
import { isoDate } from '@/lib/dates';
import { tocOf } from '@/lib/toc';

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
  const toc = tocOf(article.slug);
  const showToc = toc.wanted && toc.items.length >= 3;

  return (
    <article className="mx-auto max-w-3xl px-4 pb-8 pt-8 sm:px-6 sm:pt-12">
      <a href="/" className="text-sm text-muted-foreground hover:text-foreground">
        ← All research
      </a>
      <ArticleHeader article={article} topic={topic} />
      <div className="relative mt-8">
        <div className="article">
          <Body components={showToc ? { Contents: () => <ContentsInline items={toc.items} /> } : undefined} />
        </div>
        {showToc && <ContentsSide items={toc.items} />}
      </div>
      <AboutAuthor author={article.author} />
    </article>
  );
}
