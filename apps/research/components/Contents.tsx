import type { TocItem } from '@/lib/toc';
import { TocSpy } from '@/components/TocSpy';

// An article's contents list, from its h2 headings (lib/toc.ts). Two copies of the same links:
// - ContentsInline: after the abstract, where the MDX has <Contents />; a closed <details> on
//   phones and narrow screens, hidden on wide screens.
// - ContentsSide: a sticky list beside the text on wide screens (xl), marking the section in view.
// Each is display:none where the other shows, so a reader (or screen reader) meets one list.

export function ContentsInline({ items }: { items: TocItem[] }) {
  return (
    <details className="contents-inline group rounded-lg border border-border bg-card xl:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg px-5 py-3 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 [&::-webkit-details-marker]:hidden">
        Contents
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <nav aria-label="Contents" className="border-t border-border px-5 pb-4 pt-3">
        <ol className="m-0 list-none p-0 text-[15px] leading-snug">
          {items.map((item) => (
            <li key={item.id} className="!mt-0">
              <a
                href={`#${item.id}`}
                className="block py-1.5 text-foreground/80 no-underline hover:text-foreground dark:text-foreground/80 dark:hover:text-foreground"
              >
                {item.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </details>
  );
}

export function ContentsSide({ items }: { items: TocItem[] }) {
  return (
    // Spans the article's height beside the 48rem text column, so the list inside can stick.
    <aside className="absolute bottom-0 left-full top-0 ml-10 hidden w-48 xl:block">
      <nav aria-label="On this page" className="sticky top-8">
        <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-teal-700 dark:text-teal-300">
          On this page
        </div>
        <TocSpy items={items} />
      </nav>
    </aside>
  );
}
