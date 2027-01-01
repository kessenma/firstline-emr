import { Abstract, ModelCards } from '@/components/ArticleBlocks';
import type { MDXComponents } from 'mdx/types';
import { Ar, Finding, Findings, KeyNumbers, Table } from '@/components/mdx';
import { Figure } from '@/components/Picture';
import { LookFirstFigure, Sandwich, TwoModelsFigure, UnsureFigure } from '@/components/ArticleFigures';

// Required by @next/mdx in the App Router: the components every .mdx file can use.
const components: MDXComponents = {
  table: Table,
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
