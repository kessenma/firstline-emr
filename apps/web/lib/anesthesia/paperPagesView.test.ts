// lib/anesthesia/paperPagesView.test.ts
// Which of the chart's photos are a case's paper pages, and what each says.
import { describe, expect, test } from "bun:test";
import { PAPER_PAGE_SOURCE } from "@firstline/shared/anesthesia";
import { iso } from "@firstline/shared/anesthesia/testing";
import { paperPageLine, paperPagesOf, paperPagesPrintLine } from "./paperPagesView";

const photo = (id: string, clock: string, over: Record<string, unknown> = {}) => ({
  id,
  url: `media/${id}.jpg`,
  uploadedAt: iso(clock),
  contentType: "image/jpeg",
  source: PAPER_PAGE_SOURCE,
  caseId: "case-1",
  ...over,
});

describe("a case's paper pages", () => {
  test("only photos with the paper source that name this case, oldest first", () => {
    const photos = [
      photo("late", "16:00"),
      photo("other-case", "14:00", { caseId: "case-2" }),
      photo("chart-photo", "14:00", { source: "upload", caseId: null }),
      photo("names-the-case-but-not-paper", "14:00", { source: "upload" }),
      photo("paper-without-a-case", "14:00", { caseId: null }),
      photo("early", "15:00", { uploadedAt: new Date(iso("15:00")) }),
    ];
    expect(paperPagesOf(photos, "case-1").map((p) => p.id)).toEqual(["early", "late"]);
    expect(paperPagesOf(null, "case-1")).toEqual([]);
    expect(paperPagesOf(photos, "case-9")).toEqual([]);
  });

  test("when it was added, and that it was after the signature when so", () => {
    expect(paperPageLine(photo("p", "15:00"), iso("15:40"))).toBe("Added 3 Mar 2026 15:00");
    expect(paperPageLine(photo("p", "16:30"), iso("15:40"))).toBe("Added 3 Mar 2026 16:30, after the record was signed");
    expect(paperPageLine(photo("p", "16:30"), null)).toBe("Added 3 Mar 2026 16:30");
  });

  test("the printed line counts them and says where they are kept; none says nothing", () => {
    expect(paperPagesPrintLine(2)).toBe("Paper pages: 2, kept in the chart");
    expect(paperPagesPrintLine(0)).toBeNull();
  });
});
