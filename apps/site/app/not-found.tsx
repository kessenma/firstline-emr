import type { Metadata } from 'next';
import { SiteFooter } from '@/components/site/SiteFooter';
import { SiteNav } from '@/components/site/SiteNav';

export const metadata: Metadata = { title: 'Page not found | Firstline' };

// firstline.care is the product site for every organization, so this page
// never points at one organization's server.
export default function NotFound() {
  return (
    <>
      <SiteNav />
      <main className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center px-4 text-center">
        <h1 className="mb-3 text-3xl font-semibold tracking-[-0.02em]">Page not found</h1>
        <p className="mb-6 text-muted-foreground">
          Trying to sign in? Use the address your organization gave you, or the Firstline app.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <a className="rounded-md bg-primary px-4 py-2 text-primary-foreground" href="/">
            Home
          </a>
          <a className="rounded-md border border-border px-4 py-2 text-foreground" href="/download/">
            Get the app
          </a>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
