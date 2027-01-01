import { DOCS_URL, GITHUB_URL, SITE_URL } from '@/lib/links';

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-border/70">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>Notes from building Firstline, an open-source EMR.</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <a href={SITE_URL} className="hover:text-foreground">
            firstline.care
          </a>
          <a href={DOCS_URL} className="hover:text-foreground">
            Docs
          </a>
          <a href={GITHUB_URL} className="hover:text-foreground" target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          <a href="/feed.xml" className="hover:text-foreground">
            RSS
          </a>
        </div>
      </div>
    </footer>
  );
}
