// MDX files export `meta` next to their content (content/types.ts). @types/mdx declares only
// the default export, so this adds the named one; the two declarations merge.
declare module '*.mdx' {
  import type { ArticleMeta } from '@/content/types';
  export const meta: ArticleMeta;
}
