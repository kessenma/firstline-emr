import type { ArticleMeta } from '@/content/types';
import { Byline } from '@/components/Byline';

/** An article on the index: length, title (the whole card is the link), standfirst, byline. */
export function ArticleCard({ article }: { article: ArticleMeta }) {
  return (
    <article className="relative rounded-xl border border-border bg-card p-5 transition-colors hover:border-teal-500/60 sm:p-6">
      <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-teal-700 dark:text-teal-300">
        {article.length}
      </div>
      <h3 className="mt-1.5 text-xl font-semibold leading-snug tracking-tight sm:text-[22px]">
        <a href={`/${article.slug}/`} className="after:absolute after:inset-0 after:rounded-xl">
          {article.title}
        </a>
      </h3>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{article.standfirst}</p>
      <Byline article={article} className="mt-3 text-[13px]" />
    </article>
  );
}
