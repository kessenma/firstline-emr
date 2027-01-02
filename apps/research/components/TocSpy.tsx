'use client';

import { useEffect, useState } from 'react';
import type { TocItem } from '@/lib/toc';

// The side contents list, with the section in view marked (aria-current). One
// IntersectionObserver on the h2s; each time one crosses the top third of the window, the last
// heading above that line is the current section. Only the colour and the border colour change,
// so nothing moves. Without script the links still work.

export function TocSpy({ items }: { items: TocItem[] }) {
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    const headings = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);
    if (headings.length === 0) return;

    const update = () => {
      const line = window.innerHeight / 3;
      let id: string | null = null;
      for (const h of headings) {
        if (h.getBoundingClientRect().top <= line) id = h.id;
        else break;
      }
      setCurrent(id);
    };

    const observer = new IntersectionObserver(update, { rootMargin: '0px 0px -66% 0px' });
    headings.forEach((h) => observer.observe(h));
    update();
    return () => observer.disconnect();
  }, [items]);

  return (
    <ol className="mt-3 list-none border-l border-border p-0 text-[13px] leading-snug">
      {items.map((item) => {
        const active = item.id === current;
        return (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              aria-current={active ? 'location' : undefined}
              className={`-ml-px block border-l-2 py-1.5 pl-3 no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 motion-reduce:transition-none ${
                active
                  ? 'border-teal-600 text-foreground dark:border-teal-300'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {item.title}
            </a>
          </li>
        );
      })}
    </ol>
  );
}
