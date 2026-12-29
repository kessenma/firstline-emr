// apps/web/components/patient-chart/anesthesia/PaperPages.tsx
// The paper pages of one case (plan D12): photos of a paper anesthesia record, listed with when
// each was added, opened in the chart's viewer, and added through the chart's own upload.
//
// It sits inside an open case, so it is shown to whoever may open that case's record. A page can
// be added to a signed case too; it then says so with its time. On a demo no file is uploaded:
// a plain line stands where the button would be. A page is a picture: nothing is read out of it.
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MediaViewer } from "@/components/ui/MediaViewer";
import { useDemo } from "@/components/demo/useDemo";
import { getMediaUrls } from "@/lib/media";
import {
  PAPER_PAGES_DEMO_LINE,
  PAPER_PAGES_NOTE,
  paperPageLine,
  paperPagesOf,
  type ChartPhoto,
} from "@/lib/anesthesia/paperPagesView";
import { uploadPatientPhoto } from "../media-gallery/chartPhotoCapture";
import { PAPER_PAGE_SOURCE } from "@firstline/shared/anesthesia";
import { usePatientDashboard } from "../PatientViewModelContext";
import { PaperPageList } from "./PaperPageList";

const label = "text-xs text-muted-foreground";

export interface PaperPagesProps {
  patientId: string;
  caseId: string;
  /** When the case was signed, to say that a page was added afterwards. */
  signedAt: string | null;
  /** The viewer's account may write to the record (the upload route checks again). */
  mayAdd: boolean;
}

export function PaperPages({ patientId, caseId, signedAt, mayAdd }: PaperPagesProps) {
  const { photos, setPatientPhotos } = usePatientDashboard();
  const isDemo = useDemo() !== null;
  const pages = useMemo(() => paperPagesOf(photos as ChartPhoto[], caseId), [photos, caseId]);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    if (pages.length === 0) return;
    void getMediaUrls(pages.map((p) => p.url)).then((found) => live && setUrls((had) => new Map([...had, ...found])));
    return () => {
      live = false;
    };
  }, [pages]);

  const add = async (file: File | undefined) => {
    if (!file) return;
    setAdding(true);
    setError(null);
    try {
      // The chart's own sender: it refuses on a demo before any request, and names the case.
      const done = await uploadPatientPhoto({ patientId, file, demo: isDemo, paperPageOfCase: caseId });
      setUrls((had) => new Map(had).set(done.filePath, done.signedUrl));
      setPatientPhotos((had) => [
        ...had,
        { id: done.mediaId, url: done.filePath, contentType: done.contentType, source: PAPER_PAGE_SOURCE, caseId, uploadedAt: new Date() },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The page could not be added.");
    } finally {
      setAdding(false);
      if (picker.current) picker.current.value = "";
    }
  };

  const shown = open !== null ? pages[open] : null;
  const shownUrl = shown ? urls.get(shown.url) : undefined;

  return (
    <div className="flex flex-col gap-3" data-paper-pages>
      <PaperPageList pages={pages} urls={urls} signedAt={signedAt} onOpen={setOpen} />
      {isDemo ? (
        <p className="text-sm text-muted-foreground" data-paper-pages-demo>
          {PAPER_PAGES_DEMO_LINE}
        </p>
      ) : (
        mayAdd && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={picker}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              data-paper-page-file
              onChange={(e) => void add(e.target.files?.[0])}
            />
            <Button type="button" variant="outline" size="sm" disabled={adding} onClick={() => picker.current?.click()} data-paper-page-add>
              {adding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Add a photo of the paper record
            </Button>
          </div>
        )
      )}
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <p className={label}>{PAPER_PAGES_NOTE}</p>
      <MediaViewer
        media={shown && shownUrl ? { url: shownUrl, fileName: `Paper page ${(open ?? 0) + 1}`, mimeType: shown.contentType ?? undefined } : null}
        onClose={() => setOpen(null)}
        hasMultiple={pages.length > 1}
        // The viewer counts from one ("1 of 2"), as the chart's gallery hands it.
        currentIndex={(open ?? 0) + 1}
        totalItems={pages.length}
        onPrev={() => setOpen((i) => (i === null ? i : (i - 1 + pages.length) % pages.length))}
        onNext={() => setOpen((i) => (i === null ? i : (i + 1) % pages.length))}
        footer={shown ? <span className={label}>{paperPageLine(shown, signedAt)}</span> : undefined}
      />
    </div>
  );
}

export default PaperPages;
