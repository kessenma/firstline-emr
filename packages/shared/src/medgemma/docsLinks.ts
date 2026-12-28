// packages/shared/src/medgemma/docsLinks.ts
//
// The one place the apps take the MedGemma docs address from (docs/features/medgemma, D4; Q39).
// MedGemma is an optional local model; without one its buttons show greyed out with a link to
// this page, which says what it does and what computer it needs. The page is written by the
// docs package of My cases round 2 (D2); until then the link answers the docs site's 404.

export const MEDGEMMA_DOCS_BASE = 'https://docs.firstline.care';

/** Paths under MEDGEMMA_DOCS_BASE. */
export const MEDGEMMA_DOCS_LINKS = {
  page: '/admin/medgemma/',
} as const;

export type MedGemmaDocsLink = keyof typeof MEDGEMMA_DOCS_LINKS;

/** The full address of one docs link. */
export function medgemmaDocsUrl(link: MedGemmaDocsLink = 'page'): string {
  return MEDGEMMA_DOCS_BASE + MEDGEMMA_DOCS_LINKS[link];
}

/** The short line beside a greyed MedGemma button. */
export const MEDGEMMA_NEEDED_LINE = 'Needs MedGemma, an optional local model';
