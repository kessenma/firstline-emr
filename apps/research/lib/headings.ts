import { isValidElement, type ReactNode } from 'react';

// Heading ids for article h2s: the h2 component in mdx-components.tsx and the contents list
// (lib/toc.ts) both go through `headingId`, so a link always finds its heading.

/** "How sure is it?" -> "how-sure-is-it" */
export function headingId(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-');
}

/** The plain text of rendered children (strings, numbers, nested elements). */
export function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}
