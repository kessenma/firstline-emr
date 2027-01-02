import type { ArticleMeta } from '@/content/types';
import { formatDate, isoDate } from '@/lib/dates';

/** "Kyle Essenmacher · December 2026 · Updated December 31, 2026" */
export function Byline({ article, className = '' }: { article: ArticleMeta; className?: string }) {
  return (
    <p className={`text-muted-foreground ${className}`}>
      {article.author} · {formatDate(article.published)}{' '}
      <span className="whitespace-nowrap">
        · Updated <time dateTime={isoDate(article.updated)}>{formatDate(article.updated)}</time>
      </span>
    </p>
  );
}
