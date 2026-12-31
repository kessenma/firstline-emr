// Public URLs used across the research site.
export const RESEARCH_URL = 'https://research.firstline.care';
export const SITE_URL = 'https://firstline.care';
export const DOCS_URL = 'https://docs.firstline.care';
export const GITHUB_URL = 'https://github.com/kessenma/firstline-emr';

/** A file or folder in the Firstline repository on GitHub (main branch). */
export function repoLink(path: string): string {
  const kind = path.endsWith('/') ? 'tree' : 'blob';
  return `${GITHUB_URL}/${kind}/main/${path.replace(/\/$/, '')}`;
}
