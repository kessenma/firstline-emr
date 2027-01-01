import type { ComponentPropsWithoutRef, ReactNode } from 'react';

// Small blocks for article MDX, available in every .mdx file without an import
// (mdx-components.tsx). Plain Markdown covers the rest.

/** A row of headline numbers under the byline: <KeyNumbers items={[['124', 'made-up forms'], …]} /> */
export function KeyNumbers({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-lg border border-border bg-card px-5 py-4 sm:grid-cols-4">
      {items.map(([value, label]) => (
        <div key={label}>
          <dt className="sr-only">{label}</dt>
          <dd className="text-2xl font-semibold tabular-nums leading-tight">{value}</dd>
          <dd className="mt-0.5 text-sm leading-snug text-muted-foreground">{label}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One finding: a short figure on the left, a sentence or two on the right. */
export function Finding({ figure, children }: { figure: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-l-2 border-teal-500 pl-4 sm:flex-row sm:gap-5">
      <div className="shrink-0 text-lg font-semibold tabular-nums sm:w-32">{figure}</div>
      <div className="[&>p]:m-0">{children}</div>
    </div>
  );
}

/** A group of findings with even spacing. */
export function Findings({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-5">{children}</div>;
}

/** Arabic text inside an English sentence: right-to-left, Noto Sans Arabic. */
export function Ar({ children }: { children: ReactNode }) {
  return (
    <span lang="ar" dir="rtl">
      {children}
    </span>
  );
}

/** Markdown tables scroll sideways on narrow screens. */
export function Table(props: ComponentPropsWithoutRef<'table'>) {
  return (
    <div className="table-wrap">
      <table {...props} />
    </div>
  );
}
