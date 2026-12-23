// apps/web/components/demo/DemoHeaderMark.tsx
"use client";

// A small "Demo" pill beside the organization's name in the top bar, shown on a demo only while
// the visitor has closed the demo banner, so every page still says it is a demo. Clicking it
// shows the banner again. Renders nothing on an organization's server or while the banner is
// up. Same word, name and colours as the phone's mark (DEMO_MARK_TEXT; muted grey, light and dark).

import { FlaskConical } from "lucide-react";
import { DEMO_MARK_TEXT } from "@firstline/shared/demo";
import { showsDemoMark } from "./bannerClose";
import { useBannerClosed } from "./useBannerClosed";
import { useDemo } from "./useDemo";

export function DemoHeaderMark() {
  const demo = useDemo();
  const { look, reopen } = useBannerClosed();
  if (!showsDemoMark({ demo: demo !== null, look })) return null;

  return (
    <button
      type="button"
      onClick={reopen}
      aria-label={DEMO_MARK_TEXT.label}
      title={DEMO_MARK_TEXT.hint}
      data-demo-header-mark
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold leading-4 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <FlaskConical className="h-3 w-3" aria-hidden="true" />
      {DEMO_MARK_TEXT.word}
    </button>
  );
}
