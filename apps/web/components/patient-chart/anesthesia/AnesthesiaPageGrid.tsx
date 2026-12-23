// apps/web/components/patient-chart/anesthesia/AnesthesiaPageGrid.tsx
// The page: the paper anesthesia record's layout (plan, Screens → During, the page). Time runs
// across in 5-minute columns; drug rows on top with totals at the right; the pressure-and-pulse
// graph in the middle on a scale of 20 to 200; events below.
//
// A view only. What is in each cell comes from buildPage() in @firstline/shared/anesthesia;
// this file draws it. Every mark has the same colour whatever its value, and a value beyond the
// scale is pinned to the edge with its number written beside it.
//
// The words on it are written as calls of the reader's `t`, never as bare text: the printed
// sheet draws this same grid and stays in the record's own English, so the caller says who
// reads (`reader`). Bare text here would be marked by the build for the person at the screen.
"use client";

import React, { useEffect, useRef, useState } from "react";
import { currentI18n, msg, type I18n } from "@firstline/shared/i18n";
import { i18nFor, type PageModel, type PageRow } from "@firstline/shared/anesthesia";
import { columnWidthFor, graphLines, graphMarks, pressurePath } from "@/lib/anesthesia/pageLayout";

export const PAGE_KEY_LINE = "∨ systolic · ∧ diastolic · ● pulse · scale 20 to 200 · one column is 5 minutes";
/** The same line, marked: a screen draws `t(PAGE_KEY_TEXT)`, the printed sheet PAGE_KEY_LINE. */
export const PAGE_KEY_TEXT = msg("∨ systolic · ∧ diastolic · ● pulse · scale 20 to 200 · one column is 5 minutes");

type Row =
  | { kind: "header" }
  | { kind: "section"; title: string }
  | { kind: "row"; row: PageRow }
  | { kind: "graph" }
  | { kind: "events" };

export interface PageGridProps {
  page: PageModel;
  /** Width of one 5-minute column in pixels. With `fit`, the least width. */
  columnWidth: number;
  /** Widen the columns to fill the room when the case is short (on screen only). */
  fit?: boolean;
  /** Smaller rows and text, for the printed sheet. */
  compact?: boolean;
  /** On screen the time columns scroll sideways between the labels and the totals. */
  scroll?: boolean;
  labelWidth?: number;
  totalWidth?: number;
  /** Who reads the words on it. Left out: the person at the screen. The printed sheet names English. */
  reader?: I18n;
}

/** A column that starts on a quarter hour ("09:15") gets the stronger line, as on the paper form. */
const onQuarterHour = (label: string) => Number(label.slice(-2)) % 15 === 0;

/** Columns are never drawn wider than this, however short the case. */
const WIDEST_COLUMN = 160;

export function AnesthesiaPageGrid({
  page,
  columnWidth: leastColumnWidth,
  fit = false,
  compact = false,
  scroll = true,
  labelWidth = compact ? 112 : 150,
  totalWidth = compact ? 74 : 96,
  reader,
}: PageGridProps) {
  const { t } = i18nFor(reader ?? currentI18n());
  const count = page.columns.length;
  const scroller = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const node = scroller.current;
    if (!fit || !node || typeof ResizeObserver === "undefined") return;
    const measure = () => setRoom(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [fit]);
  const columnWidth = fit && room > 0 ? Math.min(WIDEST_COLUMN, columnWidthFor(count, room, leastColumnWidth)) : leastColumnWidth;
  const gridWidth = count * columnWidth;
  const graphHeight = compact ? 132 : 230;
  const pad = compact ? 6 : 10;
  const markSize = compact ? 4 : 6;
  const font = compact ? 9 : 12;
  const heights = { header: compact ? 15 : 28, section: compact ? 12 : 22, row: compact ? 16 : 30, events: compact ? 28 : 52 };

  const rows: Row[] = [{ kind: "header" }, { kind: "section", title: t("Drugs") }];
  page.drugRows.forEach((row) => rows.push({ kind: "row", row }));
  if (page.fluidRows.length > 0) {
    rows.push({ kind: "section", title: t("Fluids and losses") });
    page.fluidRows.forEach((row) => rows.push({ kind: "row", row }));
  }
  rows.push({ kind: "section", title: t("Pressure and pulse") }, { kind: "graph" });
  page.numberRows.forEach((row) => rows.push({ kind: "row", row }));
  rows.push({ kind: "section", title: t("Events") }, { kind: "events" });

  const heightOf = (r: Row) =>
    r.kind === "graph" ? graphHeight : r.kind === "header" ? heights.header : r.kind === "section" ? heights.section : r.kind === "events" ? heights.events : heights.row;

  const lines = graphLines(graphHeight, pad);
  const marks = graphMarks(page.points, { columnWidth, height: graphHeight, pad });
  const rowLine = "border-b border-border";
  const text: React.CSSProperties = { fontSize: font, lineHeight: 1.15 };

  return (
    <div
      className={`flex w-full overflow-hidden rounded-md border border-foreground/40 text-card-foreground ${compact ? "" : "bg-card"}`}
      data-anesthesia-page
      // The time axis runs left to right in every language, like the paper record.
      dir="ltr"
      style={text}
    >
      {/* Left: what each row is. */}
      <div className="shrink-0 border-r border-foreground/40" style={{ width: labelWidth }}>
        {rows.map((r, i) => (
          <div
            key={i}
            className={`relative flex items-center px-1.5 ${r.kind === "section" ? "" : rowLine}`}
            style={{ height: heightOf(r) }}
          >
            {r.kind === "header" && <span className="font-medium text-muted-foreground">{t("Time")}</span>}
            {r.kind === "section" && (
              <span className="whitespace-nowrap font-bold uppercase tracking-wide text-muted-foreground" style={{ fontSize: font - 1 }}>
                {r.title}
              </span>
            )}
            {r.kind === "row" && <span className="font-medium">{r.row.label}</span>}
            {r.kind === "graph" &&
              lines
                .filter((l) => l.strong)
                .map((l) => (
                  <span
                    key={l.value}
                    className="absolute right-1.5 text-muted-foreground"
                    style={{ top: l.y - font * 0.6, fontSize: font - 1 }}
                  >
                    {l.value}
                  </span>
                ))}
            {r.kind === "events" && <span className="font-medium text-muted-foreground">{t("Marks")}</span>}
          </div>
        ))}
      </div>

      {/* Middle: the time grid. */}
      <div ref={scroller} className={`min-w-0 flex-1 ${scroll ? "overflow-x-auto" : "overflow-hidden"}`} data-anesthesia-page-scroller>
        <div style={{ width: gridWidth }}>
          {rows.map((r, i) => {
            const h = heightOf(r);
            if (r.kind === "section") return <div key={i} style={{ height: h }} />;
            if (r.kind === "graph") {
              return (
                <div key={i} className={rowLine} style={{ height: h }}>
                  <svg width={gridWidth} height={h} role="img" aria-label={t("Blood pressure and pulse over time")} className="block text-foreground">
                    {page.columns.map((c) => (
                      <line
                        key={`c${c.index}`}
                        x1={c.index * columnWidth}
                        x2={c.index * columnWidth}
                        y1={0}
                        y2={h}
                        stroke="currentColor"
                        strokeOpacity={onQuarterHour(c.label) ? 0.35 : 0.15}
                        strokeWidth={1}
                      />
                    ))}
                    {lines.map((l) => (
                      <line
                        key={`l${l.value}`}
                        x1={0}
                        x2={gridWidth}
                        y1={l.y}
                        y2={l.y}
                        stroke="currentColor"
                        strokeOpacity={l.strong ? 0.35 : 0.15}
                        strokeWidth={1}
                      />
                    ))}
                    {marks.map((m, n) => (
                      <g key={n}>
                        {m.kind === "pulse" ? (
                          <circle cx={m.x} cy={m.y} r={markSize / 2} fill="currentColor" />
                        ) : (
                          <path d={pressurePath(m, markSize)} stroke="currentColor" strokeWidth={compact ? 1.5 : 2} fill="none" />
                        )}
                        {m.offScale && (
                          <text x={m.x + markSize + 2} y={m.y + 4} fontSize={font - 2} fill="currentColor">
                            {String(m.value)}
                          </text>
                        )}
                      </g>
                    ))}
                  </svg>
                </div>
              );
            }
            return (
              <div key={i} className={`flex ${rowLine}`} style={{ height: h }}>
                {page.columns.map((c) => (
                  <div
                    key={c.index}
                    className="flex shrink-0 flex-col items-center justify-center overflow-hidden border-r border-border text-center"
                    style={{ width: columnWidth, wordBreak: "break-all" }}
                  >
                    {r.kind === "header" && (
                      // Only the quarter hours carry their time when the columns are narrow.
                      <span className="whitespace-nowrap text-muted-foreground" style={{ fontSize: font - 1 }}>
                        {columnWidth >= 40 || onQuarterHour(c.label) ? c.label : ""}
                      </span>
                    )}
                    {r.kind === "row" && <span>{r.row.cells[c.index]}</span>}
                    {r.kind === "events" &&
                      page.eventCells[c.index].slice(0, 3).map((e, n) => (
                        <span key={n} className="whitespace-nowrap font-semibold" style={{ fontSize: font - 1 }} title={`${e.time} ${e.label}`}>
                          {e.mark}
                        </span>
                      ))}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: totals, as on the paper form. */}
      <div className="shrink-0 border-l border-foreground/40" style={{ width: totalWidth }}>
        {rows.map((r, i) => (
          <div key={i} className={`flex items-center px-1.5 ${r.kind === "section" ? "" : rowLine}`} style={{ height: heightOf(r) }}>
            {r.kind === "header" && <span className="font-medium text-muted-foreground">{t("Totals")}</span>}
            {r.kind === "row" && <span className="font-semibold">{r.row.total}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default AnesthesiaPageGrid;
