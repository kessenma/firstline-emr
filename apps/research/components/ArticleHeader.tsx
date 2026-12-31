import type { Article } from '@/content/articles';
import type { Topic } from '@/content/types';
import { Byline } from '@/components/Byline';
import { HeroWords } from '@/components/HeroWords';

// An article's title block: topic line, title, standfirst and byline, over a field of
// flickering Arabic intake words (HeroWords). The text is plain HTML and paints first; the
// words fade in behind it once the script runs. Styles: .article-hero in styles/globals.css.
export function ArticleHeader({ article, topic }: { article: Article; topic?: Topic }) {
  return (
    <header className="article-hero mt-6">
      <HeroWords />
      <i className="article-hero-scrim" aria-hidden="true" />
      <div className="relative">
        <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-teal-700 dark:text-teal-300">
          {article.length}
          {topic ? ` · ${topic.title}` : ''}
        </div>
        <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight sm:text-[40px] sm:leading-[1.15]">
          {article.title}
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{article.standfirst}</p>
        <Byline article={article} className="mt-4 text-sm" />
      </div>
    </header>
  );
}
