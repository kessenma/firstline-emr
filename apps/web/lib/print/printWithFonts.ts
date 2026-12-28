// apps/web/lib/print/printWithFonts.ts
// The `print` step for react-to-print: wait until the print frame has loaded the faces its text
// uses (Inter), then print (design-system Phase 10).
//
// react-to-print copies the page's stylesheets into a fresh frame and calls print() straight
// away. At that moment the frame has not fetched any web font yet (every face "unloaded"), so
// the PDF could come out in the fallback face. Here the frame's own font set is asked to load
// the root's family in each weight, with a time limit so a missing file never blocks printing.

/** What this needs of the print frame (an HTMLIFrameElement in the browser). */
export interface PrintFrame {
  contentDocument: {
    body: { firstElementChild: unknown } | null;
    fonts?: { load(font: string): Promise<unknown>; ready: Promise<unknown> };
  } | null;
  contentWindow: {
    getComputedStyle(el: never): { fontFamily: string };
    print(): void;
  } | null;
}

/** The weights the UI face is drawn in (regular, medium, semibold, bold). */
export const PRINT_FONT_WEIGHTS = [400, 500, 600, 700] as const;

/** How long printing waits for fonts at most, in ms. */
export const PRINT_FONT_WAIT_MS = 4000;

export async function printWithFonts(frame: PrintFrame, waitMs: number = PRINT_FONT_WAIT_MS): Promise<void> {
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) return;
  const root = doc.body?.firstElementChild ?? doc.body;
  const family = root ? win.getComputedStyle(root as never).fontFamily : "";
  if (doc.fonts && family) {
    const fonts = doc.fonts;
    const loads = PRINT_FONT_WEIGHTS.map((w) => fonts.load(`${w} 16px ${family}`).catch(() => null));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, waitMs);
    });
    await Promise.race([Promise.all(loads).then(() => fonts.ready), limit]);
    if (timer) clearTimeout(timer);
  }
  win.print();
}
