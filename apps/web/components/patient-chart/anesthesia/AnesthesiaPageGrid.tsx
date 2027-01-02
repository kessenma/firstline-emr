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
// A drip (round 2) is a row of its own: a bar from its start to its stop, with the rate written
// as typed where it was set, and the total a person entered at the right. A bar is the same
// whatever the rate.
"use client";

import React, { useEffect, useRef, useState } from "react";
import { currentI18n, msg, type I18n } from "@firstline/shared/i18n";
import { COLUMN_MIN, i18nFor, rateLines, type PageDripRow, type PageModel, type PageRow } from "@firstline/shared/anesthesia";
import { printRoleStyle, printRoles, ptToPx } from "@firstline/shared/theme";
import { columnWidthFor, graphLines, graphMarks, pressurePath } from "@/lib/anesthesia/pageLayout";

export const PAGE_KEY_LINE = "∨ systolic · ∧ diastolic · ● pulse · scale 20 to 200 · one column is 5 minutes";
/** The same line, marked: a screen draws `t(PAGE_KEY_TEXT)`, the printed sheet PAGE_KEY_LINE. */
export const PAGE_KEY_TEXT = msg("∨ systolic · ∧ diastolic · ● pulse · scale 20 to 200 · one column is 5 minutes");

type Row =
  | { kind: "header" }
  | { kind: "section"; title: string }
  | { kind: "row"; row: PageRow }
  | { kind: "drip"; row: PageDripRow }
  | { kind: "graph" }
  | { kind: "events" };

export interface PageGridProps {
  page: PageModel;
  /** Width of one 5-minute column in pixels. With `fit`, the least width. */
  columnWidth: number;
  /** Widen the columns to fill the room when the case is short (on screen only). */
  fit?: boolean;
  /** Smaller rows, and the print roles in points (cells 9.5 pt, labels 8 pt), for the printed sheet. */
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

/** Screen sizes in px; the printed sheet uses the print roles (pt) instead. */
const SCREEN_TEXT_PX = 12;
const SCREEN_TEXT: React.CSSProperties = { fontSize: SCREEN_TEXT_PX, lineHeight: 1.15 };
const SCREEN_SMALL: React.CSSProperties = { fontSize: 11 };
const SCREEN_MARK: React.CSSProperties = { fontSize: 10 };
// Doses and readings line up in their columns (tabular figures, on paper only: Inter's tnum also
// widens the hyphen, so it stays off running text).
const PRINT_TEXT: React.CSSProperties = {
  fontSize: printRoleStyle("bodyDense").fontSize,
  lineHeight: printRoleStyle("bodyDense").lineHeight,
  fontVariantNumeric: "tabular-nums",
};
const PRINT_SMALL: React.CSSProperties = { fontSize: printRoleStyle("label").fontSize, lineHeight: printRoleStyle("label").lineHeight };

export function AnesthesiaPageGrid({
  page,
  columnWidth: leastColumnWidth,
  fit = false,
  compact = false,
  scroll = true,
  labelWidth = compact ? 136 : 150,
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
  const text = compact ? PRINT_TEXT : SCREEN_TEXT;
  /** Time labels, section titles, the scale's numbers and the event marks. */
  const small = compact ? PRINT_SMALL : SCREEN_SMALL;
  /** The number written beside a mark off the scale (SVG text). */
  const markText = compact ? PRINT_SMALL : SCREEN_MARK;
  /** Height of one printed label line in px, to centre the scale's numbers on their lines. */
  const smallPx = ptToPx(printRoles.label.fontSize);
  // Printed rows hold 9.5 pt text on a 12 pt line (16 px); the events row up to three 8 pt marks.
  const heights = { header: compact ? 18 : 28, section: compact ? 14 : 22, row: compact ? 18 : 30, events: compact ? 40 : 52 };

  const rows: Row[] = [{ kind: "header" }, { kind: "section", title: t("Drugs") }];
  page.drugRows.forEach((row) => rows.push({ kind: "row", row }));
  if (page.dripRows && page.dripRows.length > 0) {
    rows.push({ kind: "section", title: "Drips" });
    page.dripRows.forEach((row) => rows.push({ kind: "drip", row }));
  }
  if (page.fluidRows.length > 0) {
    rows.push({ kind: "section", title: t("Fluids and losses") });
    page.fluidRows.forEach((row) => rows.push({ kind: "row", row }));
  }
  rows.push({ kind: "section", title: t("Pressure and pulse") }, { kind: "graph" });
  page.numberRows.forEach((row) => rows.push({ kind: "row", row }));
  rows.push({ kind: "section", title: t("Events") }, { kind: "events" });

  // A drip's rates are written one under the other, each on a line of its own (rateLines), so
  // two set a minute apart are not printed over each other. Its row grows by a line per further
  // rate; how tall it is follows from how many rates it has, never from what was typed.
  const rateLine = compact ? 11 : 13;
  const rateTop = compact ? 1 : 3;
  const heightOf = (r: Row) =>
    r.kind === "graph"
      ? graphHeight
      : r.kind === "header"
        ? heights.header
        : r.kind === "section"
          ? heights.section
          : r.kind === "events"
            ? heights.events
            : r.kind === "drip"
              ? heights.row + Math.max(0, r.row.marks.length - 1) * rateLine
              : heights.row;

  const lines = graphLines(graphHeight, pad);
  const marks = graphMarks(page.points, { columnWidth, height: graphHeight, pad });
  const rowLine = "border-b border-border";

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
              <span className="whitespace-nowrap font-bold uppercase tracking-wide text-muted-foreground" style={small}>
                {r.title}
              </span>
            )}
            {r.kind === "row" && <span className="font-medium">{r.row.label}</span>}
            {r.kind === "drip" && <span className="truncate font-medium">{r.row.label}</span>}
            {r.kind === "graph" &&
              lines
                .filter((l) => l.strong)
                .map((l) => (
                  <span
                    key={l.value}
                    className="absolute right-1.5 text-muted-foreground"
                    style={compact ? { ...small, lineHeight: 1, top: l.y - smallPx / 2 } : { ...small, top: l.y - SCREEN_TEXT_PX * 0.6 }}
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
            if (r.kind === "drip") {
              // A bar from the start to the stop, at the same weight whatever the rate. A drip
              // with no stop on the record runs on to the edge, open-ended.
              const perMinute = columnWidth / COLUMN_MIN;
              const drip = r.row;
              const from = drip.fromMinute ?? drip.marks[0]?.minute ?? drip.toMinute ?? 0;
              const to = drip.toMinute ?? count * COLUMN_MIN;
              const left = Math.max(0, from * perMinute);
              const right = Math.min(gridWidth, Math.max(left, to * perMinute));
              const cap = compact ? 6 : 8;
              const lineOf = rateLines(drip.marks.map((m) => m.minute));
              return (
                <div key={i} className={`relative ${rowLine}`} style={{ height: h, width: gridWidth }} data-drip-row={drip.id}>
                  {right > left && <div className="absolute bg-foreground" style={{ left, width: right - left, bottom: compact ? 3 : 5, height: 2 }} data-drip-bar />}
                  {drip.fromMinute !== null && !drip.continues?.before && (
                    <div className="absolute bg-foreground" style={{ left, bottom: compact ? 3 : 5, width: 2, height: cap }} />
                  )}
                  {drip.toMinute !== null && !drip.continues?.after && (
                    <div className="absolute bg-foreground" style={{ left: Math.max(0, right - 2), bottom: compact ? 3 : 5, width: 2, height: cap }} data-drip-stop />
                  )}
                  {drip.marks.map((m, n) => (
                    <span
                      key={n}
                      className="absolute whitespace-nowrap font-medium"
                      style={{ ...small, lineHeight: 1, left: Math.max(0, m.minute * perMinute) + 3, top: rateTop + lineOf[n] * rateLine }}
                      data-drip-rate={lineOf[n]}
                    >
                      {m.text}
                    </span>
                  ))}
                </div>
              );
            }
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
                          <text x={m.x + markSize + 2} y={m.y + 4} style={markText} fill="currentColor">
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
                      <span className="whitespace-nowrap text-muted-foreground" style={small}>
                        {columnWidth >= 40 || onQuarterHour(c.label) ? c.label : ""}
                      </span>
                    )}
                    {r.kind === "row" && <span>{r.row.cells[c.index]}</span>}
                    {r.kind === "events" &&
                      page.eventCells[c.index].slice(0, 3).map((e, n) => (
                        <span key={n} className="whitespace-nowrap font-semibold" style={small} title={`${e.time} ${e.label}`}>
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
            {r.kind === "drip" && <span className="font-semibold">{r.row.total}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default AnesthesiaPageGrid;
