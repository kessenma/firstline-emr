"use client";

// apps/web/components/ui/pdfViewer.tsx
//
// The web app's one PDF viewer: MediaViewer (patient chart, image storage,
// staff messages, mission files, feedback attachments), the admin license
// modal and the signup license preview all use it.
//
// The PDF is shown by the browser's own PDF viewer in a frame, loaded from
// Firstline's own origin: stored files go through
// /api/media/get-signed-url?proxy=true (see lib/media/pdfSource.ts), local
// previews use their blob: URL. No outside viewer page is involved. The
// browser's viewer brings page navigation, zoom, rotate, search and print, so
// the toolbar here keeps only what it lacks: open in a new tab, download and
// the larger view. Browsers without a built-in PDF viewer (Chrome on Android)
// get Open and Download buttons instead of an empty frame.

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { Button, buttonVariants } from "./button";
import { cn } from "@/lib/utils";
import { isProxiedPdfSource, pdfViewerSource } from "@/lib/media/pdfSource";

interface PdfViewerProps {
  /** Signed storage URL, storage key, same-origin path or local blob: URL. */
  src: string;
  title?: string;
  className?: string;
  /** Overrides the built-in download (a same-origin link to the file). */
  onDownload?: () => void;
}

type LoadState = "checking" | "ready" | "missing" | "failed";

function downloadName(title: string): string {
  const base = title.trim() || "document";
  return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
}

export const PdfViewer: React.FC<PdfViewerProps> = ({
  src,
  title = "PDF Document",
  className = "",
  onDownload,
}) => {
  const [origin, setOrigin] = useState<string | undefined>(undefined);
  const [inlineSupported, setInlineSupported] = useState(true);
  // Results are tied to the address they were for, so switching files never
  // frames the next file before its check has answered.
  const [check, setCheck] = useState<{ src: string; state: LoadState } | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    // false only where the browser has no built-in viewer; older browsers
    // without the property are assumed to have one.
    setInlineSupported(
      (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled !== false,
    );
  }, []);

  const viewerSrc = useMemo(() => pdfViewerSource(src, origin), [src, origin]);
  const loadState: LoadState = check && check.src === viewerSrc ? check.state : "checking";
  const frameLoaded = loadedSrc === viewerSrc;

  // Escape leaves the larger view only; capture so a surrounding MediaViewer
  // doesn't also close.
  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setIsFullscreen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [isFullscreen]);

  // Ask the proxy whether the file exists before framing it, so a missing
  // file shows a message rather than an error response inside the frame.
  useEffect(() => {
    if (!viewerSrc || !isProxiedPdfSource(viewerSrc)) {
      setCheck({ src: viewerSrc, state: "ready" });
      return;
    }
    let cancelled = false;
    const settle = (state: LoadState) => {
      if (!cancelled) setCheck({ src: viewerSrc, state });
    };
    fetch(viewerSrc, { method: "HEAD", credentials: "same-origin" })
      .then((res) => settle(res.ok ? "ready" : res.status === 404 ? "missing" : "failed"))
      .catch(() => settle("failed"));
    return () => {
      cancelled = true;
    };
  }, [viewerSrc]);

  const iconLink = cn(buttonVariants({ variant: "outline", size: "sm" }), "text-sm");

  const downloadControl = onDownload ? (
    <Button type="button" variant="outline" size="sm" onClick={onDownload} aria-label="Download">
      <Download className="h-4 w-4" />
    </Button>
  ) : (
    <a href={viewerSrc} download={downloadName(title)} className={iconLink} aria-label="Download">
      <Download className="h-4 w-4" />
    </a>
  );

  const openControl = (
    <a
      href={viewerSrc}
      target="_blank"
      rel="noopener noreferrer"
      className={iconLink}
      aria-label="Open in a new tab"
      title="Open in a new tab"
    >
      <ExternalLink className="h-4 w-4" />
    </a>
  );

  const errorMessage = (heading: string, detail: string) => (
    <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="rounded-full bg-muted p-4">
        <FileText className="h-8 w-8 text-destructive" />
      </div>
      <p className="font-medium text-destructive">{heading}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{detail}</p>
    </div>
  );

  const body = () => {
    if (loadState === "missing") {
      return errorMessage("This file is no longer available", "It may have been removed from storage.");
    }
    if (loadState === "failed") {
      return errorMessage("Could not load this PDF", "Try again, or open it in a new tab.");
    }
    if (!inlineSupported) {
      return (
        <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-4 p-6 text-center">
          <div className="rounded-full bg-muted p-4">
            <FileText className="h-8 w-8 text-muted-foreground" />
          </div>
          <div className="flex flex-col gap-1">
            <p className="break-all font-medium text-foreground">{title}</p>
            <p className="text-sm text-muted-foreground">
              This browser opens PDFs outside the page.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <a
              href={viewerSrc}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ variant: "default" }), "gap-2 text-sm")}
            >
              <ExternalLink className="h-4 w-4" />
              Open PDF
            </a>
            <a
              href={viewerSrc}
              download={downloadName(title)}
              className={cn(buttonVariants({ variant: "outline" }), "gap-2 text-sm")}
            >
              <Download className="h-4 w-4" />
              Download
            </a>
          </div>
        </div>
      );
    }
    return (
      <>
        {(loadState === "checking" || !frameLoaded) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-background/75">
            <Loader2 className="h-8 w-8 animate-spin" />
            <span>Loading PDF...</span>
          </div>
        )}
        {loadState === "ready" && viewerSrc && (
          <iframe
            key={viewerSrc}
            src={viewerSrc}
            title={title}
            className="w-full flex-1 border-0 bg-muted"
            onLoad={() => setLoadedSrc(viewerSrc)}
            style={{ minHeight: isFullscreen ? 0 : "500px" }}
          />
        )}
      </>
    );
  };

  const content = (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-lg bg-card",
        isFullscreen ? "h-full w-full" : className,
      )}
      data-pdf-viewer
    >
      <div className="flex items-center justify-between gap-3 border-b bg-muted p-3">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate text-sm font-medium text-foreground" title={title}>
            {title}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {openControl}
          {downloadControl}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsFullscreen(!isFullscreen)}
            aria-label={isFullscreen ? "Smaller view" : "Larger view"}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">{body()}</div>
    </div>
  );

  if (isFullscreen && typeof document !== "undefined") {
    // Portalled above everything, MediaViewer's own overlay included (a Dialog
    // would open underneath it).
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="pointer-events-auto fixed inset-0 z-[120] flex flex-col bg-background/95 p-2 backdrop-blur-sm sm:p-4"
      >
        {content}
      </div>,
      document.body,
    );
  }

  return content;
};

export default PdfViewer;
