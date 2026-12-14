// apps/web/components/messages/DocumentMessage.tsx
"use client";

// A document sent in staff messages. PDFs open in the shared viewer
// (MediaViewer → PdfViewer); every document downloads from Firstline's own
// origin through the media route, which checks the reader is in the thread.

import { useEffect, useState } from "react";
import { Download, FileText } from "lucide-react";
import { resolveMediaType } from "@firstline/shared/media";
import { MediaViewer } from "@/components/ui/MediaViewer";
import { sameOriginMediaUrl } from "@/lib/media/pdfSource";

interface DocumentMessageProps {
  name: string;
  /** Signed storage URL from the media route. */
  signedUrl: string;
  /** Storage key, when known. */
  mediaUrl?: string;
}

export function DocumentMessage({ name, signedUrl, mediaUrl }: DocumentMessageProps) {
  const [origin, setOrigin] = useState<string | undefined>(undefined);
  const [viewing, setViewing] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);

  const isPdf = resolveMediaType({ url: mediaUrl || signedUrl, fileName: name }) === "pdf";
  const downloadHref = sameOriginMediaUrl(mediaUrl || signedUrl, origin);

  const label = (
    <>
      <div className="flex-shrink-0">
        <div className="w-10 h-10 bg-muted rounded-lg flex items-center justify-center">
          <FileText className="h-5 w-5 text-primary" />
        </div>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground truncate">{name}</p>
        <p className="text-xs text-muted-foreground">
          {isPdf ? "Click to open" : "Click to download"}
        </p>
      </div>
    </>
  );

  return (
    <div className="flex items-center gap-3 p-3 bg-muted rounded-lg border border-border">
      {isPdf ? (
        <button
          type="button"
          onClick={() => setViewing(true)}
          className="flex flex-1 min-w-0 items-center gap-3 text-left"
        >
          {label}
        </button>
      ) : (
        <a href={downloadHref} download={name} className="flex flex-1 min-w-0 items-center gap-3 text-sm">
          {label}
        </a>
      )}
      <a
        href={downloadHref}
        download={name}
        aria-label={`Download ${name}`}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-sm text-foreground hover:bg-accent"
      >
        <Download className="h-4 w-4" />
      </a>
      <MediaViewer
        media={viewing ? { url: signedUrl, fileName: name, type: "pdf" } : null}
        onClose={() => setViewing(false)}
      />
    </div>
  );
}
