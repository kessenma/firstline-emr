import { ArticleCard } from '@/components/ArticleCard';
import { Picture } from '@/components/Picture';
import { topicsWithArticles } from '@/content/articles';

export default function ResearchIndex() {
  const topics = topicsWithArticles();
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6">
      <section className="pb-8 pt-12 sm:pt-16">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Research</h1>
        <p className="mt-3 text-lg text-muted-foreground">
          What we test before Firstline ships a feature, how we test it, and what we found.
        </p>
        {/* Decorative: a phone with an intake form, a pill bottle and a stethoscope (art/hero-clay.py). */}
        <Picture name="hero-clay" alt="" priority className="mt-6 sm:mt-8" />
      </section>

      {topics.map((topic) => (
        <section key={topic.id} className="mt-6 first-of-type:mt-0" aria-labelledby={`topic-${topic.id}`}>
          <h2
            id={`topic-${topic.id}`}
            className="font-mono text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground"
          >
            {topic.title}
          </h2>
          <p className="mb-4 mt-1 text-[15px] text-muted-foreground">{topic.lead}</p>
          <div className="grid gap-4">
            {topic.articles.map((article) => (
              <ArticleCard key={article.slug} article={article} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
