import { Abstract, ModelCards } from '@/components/ArticleBlocks';
import type { ComponentPropsWithoutRef } from 'react';
import type { MDXComponents } from 'mdx/types';
import { headingId, textOf } from '@/lib/headings';
import { Ar, Finding, Findings, KeyNumbers, Table } from '@/components/mdx';
import { Figure } from '@/components/Picture';
import { LookFirstFigure, Sandwich, TwoModelsFigure, UnsureFigure } from '@/components/ArticleFigures';

// Required by @next/mdx in the App Router: the components every .mdx file can use.
const components: MDXComponents = {
  table: Table,
  // `##` headings get an id from their text, for links and the contents list (lib/toc.ts).
  h2: ({ id, children, ...props }: ComponentPropsWithoutRef<'h2'>) => (
    <h2 id={id ?? headingId(textOf(children))} {...props}>
      {children}
    </h2>
  ),
  // <Contents /> marks where the contents list goes; the article page fills it in.
  Contents: () => null,
  // Article blocks (components/mdx.tsx)
  KeyNumbers,
  Abstract,
  ModelCards,
  Finding,
  Findings,
  Ar,
  Figure,
  // Figures for the MedGemma article (components/ArticleFigures.tsx)
  Sandwich,
  LookFirstFigure,
  UnsureFigure,
  TwoModelsFigure,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
