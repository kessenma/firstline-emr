import { getCodeMap, getHistory, source } from '@/lib/source';
import { CodeMap } from '@/components/code-map';
import { ModuleTags } from '@/components/module-tag';
import { getModules } from '@/lib/modules';
import Link from 'next/link';
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from 'fumadocs-ui/layouts/docs/page';
import { notFound } from 'next/navigation';
import { getMDXComponents } from '@/components/mdx';
import type { Metadata } from 'next';
import { createRelativeLink } from 'fumadocs-ui/mdx';
import { getMarkdownUrl, getPageImageUrl, gitConfig } from '@/lib/shared';

export default async function Page(props: PageProps<'/[[...slug]]'>) {
  const params = await props.params;
  const historyOf = historyTarget(params.slug);
  if (historyOf) return <HistoryPage page={historyOf} />;
  const page = source.getPage(params.slug);
  if (!page) notFound();

  const MDX = page.data.body;
  const { keyFiles, code } = getCodeMap(page.data);
  const hasHistory = Boolean(getHistory(page.slugs));
  const markdownUrl = getMarkdownUrl(page.url);
  const githubUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/${gitConfig.contentDir}/${encodeURI(page.path)}`;

  return (
    <DocsPage toc={page.data.toc} full={page.data.full}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <ModuleTags modules={getModules(page.data)} />
      <DocsDescription className="mb-0">{page.data.description}</DocsDescription>
      <div className="flex flex-row gap-2 items-center border-b pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl} />
      </div>
      <DocsBody>
        <MDX
          components={getMDXComponents({
            // lets pages link to each other with relative file paths
            a: createRelativeLink(source, page),
          })}
        />
        <CodeMap
          keyFiles={keyFiles}
          code={code}
          historyUrl={hasHistory ? historyUrl(page.url) : undefined}
        />
      </DocsBody>
    </DocsPage>
  );
}

const historyUrl = (pageUrl: string) => `${pageUrl.replace(/\/$/, '')}/history/`;

/** `/<page>/history/` -> the docs page whose history it is (only when that history file exists). */
function historyTarget(slug: string[] | undefined) {
  if (!slug?.length || slug[slug.length - 1] !== 'history') return undefined;
  const pageSlugs = slug.slice(0, -1);
  if (source.getPage(slug)) return undefined; // a real page named "history" wins
  const page = source.getPage(pageSlugs);
  return page && getHistory(page.slugs) ? page : undefined;
}

/** A page's history: plain text, newest first, no table of contents. */
function HistoryPage({ page }: { page: NonNullable<ReturnType<typeof source.getPage>> }) {
  const entry = getHistory(page.slugs)!;
  const Body = entry.body;
  return (
    <DocsPage toc={[]} full={false}>
      <DocsTitle>History: {page.data.title}</DocsTitle>
      <DocsDescription className="mb-0">
        Big changes to this part of Firstline, newest first. Back to{' '}
        <Link href={page.url} className="underline">
          {page.data.title}
        </Link>
        . All pages: <Link href="/changelog/" className="underline">changelog</Link>.
      </DocsDescription>
      <DocsBody>
        <Body components={getMDXComponents()} />
      </DocsBody>
    </DocsPage>
  );
}

export async function generateStaticParams() {
  const params = source.generateParams();
  const histories = source
    .getPages()
    .filter((p) => getHistory(p.slugs))
    .map((p) => ({ slug: [...p.slugs, 'history'] }));
  return [...params, ...histories];
}

export async function generateMetadata(props: PageProps<'/[[...slug]]'>): Promise<Metadata> {
  const params = await props.params;
  const historyOf = historyTarget(params.slug);
  if (historyOf) {
    return {
      title: `History: ${historyOf.data.title}`,
      description: `Big changes to ${historyOf.data.title}, newest first.`,
      robots: { index: false },
    };
  }
  const page = source.getPage(params.slug);
  if (!page) notFound();

  return {
    title: page.data.title,
    description: page.data.description,
    openGraph: {
      images: getPageImageUrl(page).url,
    },
  };
}
