import { FirstlineMark } from '@/components/FirstlineMark';
import { ThemeToggle } from '@/components/ThemeToggle';
import { DOCS_URL, SITE_URL } from '@/lib/links';

/** Top bar: "Firstline Research" on the left (home of this site), the main site and docs on the right. */
export function SiteHeader() {
  return (
    <header className="border-b border-border/70">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <a href="/" className="flex items-center gap-2 text-foreground">
          <FirstlineMark className="h-6 w-6" aria-hidden="true" />
          <span className="text-[17px] font-bold">Firstline</span>
          <span className="text-[17px] font-normal text-muted-foreground">Research</span>
        </a>
        <nav aria-label="Firstline" className="flex items-center gap-1 text-sm font-medium">
          <a href={SITE_URL} className="hidden rounded-md px-2.5 py-2 text-foreground/75 hover:text-foreground sm:inline-block">
            firstline.care
          </a>
          <a href={DOCS_URL} className="rounded-md px-2.5 py-2 text-foreground/75 hover:text-foreground">
            Docs
          </a>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
