export const DOCS_ORIGIN: string;
export interface CodeMapGroup {
  id: string;
  label: string;
  test: (repoPath: string) => boolean;
}
export const GROUPS: CodeMapGroup[];
export function groupOf(repoPath: string): CodeMapGroup;
export interface CodeMapItem {
  path: string;
  line: number;
}
export function readCodeMap(text: string): {
  keyFiles: CodeMapItem[];
  code: CodeMapItem[];
  errors: { line: number; message: string }[];
};
export function pageUrlFromContentPath(contentRelPath: string): string;
export function commentMarker(repoPath: string): string | null;
export const DOCS_COMMENT: RegExp;
export function docsCommentLine(marker: string, urls: string[]): string;
export function withDocsComment(content: string, marker: string, urls: string[]): string;
export function readDocsComment(content: string): string[];
