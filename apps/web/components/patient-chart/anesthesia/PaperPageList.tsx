// apps/web/components/patient-chart/anesthesia/PaperPageList.tsx
// The paper pages of one case as a list: what each page says, and a way to open it. It loads
// nothing and holds no state (PaperPages.tsx does), so it can be drawn anywhere.
"use client";

import React from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NO_PAPER_PAGE, isPdfPage, paperPageLine, type ChartPhoto } from "@/lib/anesthesia/paperPagesView";
import { t } from "@firstline/shared/i18n";

const label = "text-xs text-muted-foreground";

export function PaperPageList({
  pages,
  urls,
  signedAt,
  onOpen,
}: {
  pages: readonly ChartPhoto[];
  /** Signed addresses by the photo's stored path; a page without one yet shows its line only. */
  urls: ReadonlyMap<string, string>;
  signedAt: string | null;
  onOpen?: (index: number) => void;
}) {
  if (pages.length === 0) return <p className="text-sm text-muted-foreground">{NO_PAPER_PAGE}</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-paper-page-list>
      {pages.map((page, index) => {
        const url = urls.get(page.url);
        return (
          <li key={page.id} className="flex min-w-0 flex-col gap-1" data-paper-page={page.id}>
            {/* The design system's button, shaped as the page's small picture (its own height and
                padding are taken off: the picture fills it). */}
            <Button
              type="button"
              intent="ghost"
              onClick={() => onOpen?.(index)}
              disabled={!url}
              aria-label={t("Open paper page {page} of {pages}", { page: index + 1, pages: pages.length })}
              className="aspect-[4/3] h-auto! w-full overflow-hidden border border-border bg-muted p-0! pointer-coarse:h-auto!"
            >
              {url && !isPdfPage(page) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={url} alt={t("Paper page {page}", { page: index + 1 })} className="h-full w-full object-cover object-top" />
              ) : (
                <FileText className="h-8 w-8 text-muted-foreground" aria-hidden />
              )}
            </Button>
            <span className="text-sm text-foreground">{t("Page {page}", { page: index + 1 })}</span>
            <span className={label}>{paperPageLine(page, signedAt)}</span>
          </li>
        );
      })}
    </ul>
  );
}

export default PaperPageList;
