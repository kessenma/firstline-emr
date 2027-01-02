// apps/web/components/anesthesia-drugs/NeededListView.tsx
//
// "Print or save the list" on a mission's drugs sheet (docs/features/anesthesia/
// drugs-on-a-mission, phase DR4): the rows ticked as needed, for whoever packs. A page to
// print and a CSV file, both from the sheet the caller has already read: no request is made
// here, so whoever may read the sheet gets the list and nobody else.
//
// The list shows what people typed: each value with the account that typed it and when. The
// one figure the app works out is the sheet's own "short by" line, drawn by the sheet's own
// part (`ShortByLine`, which asks the shared `shortBy`): this file does no arithmetic. Nothing is
// added up: there is no total, no count of rows and no line under the table. Rows keep the
// order the server sent (by name). Nothing is coloured or marked by a value or by its age.
// The list names no patient, no case and no author of a record.
//
// `NeededListSheet` is the element that is printed; it holds no state. `NeededListPanel` holds
// the print and the file.
"use client";

import React, { useCallback, useRef } from "react";
import { useReactToPrint } from "react-to-print";
import { partStamp, type DrugSheetRowView, type SheetPart } from "@firstline/shared/anesthesia";
import { ANESTHESIA_BETA_NOTE } from "@firstline/shared/beta-features";
import { currentI18n, t } from "@firstline/shared/i18n";
import { Clinical } from "@firstline/shared/i18n/react";
import { ANESTHESIA_RECORD_MODULE, useModule } from "@/components/modules/useModule";
import { Button } from "@/components/ui/button";
import { Heading, Text } from "@/components/ui/text";
import { shown } from "@/lib/i18n/labels";
import { ShortByLine, partValueWords } from "./MissionDrugSheetView";
import { neededCsv, neededCsvFileName, neededRows } from "./neededList";

export interface NeededListSheetProps {
  mission: { id: string | null; name: string };
  rows: readonly DrugSheetRowView[];
  /** The moment the list was made: the page says it, and the ages in a "short by" line are counted from it. */
  now: Date;
  /** How a stored time reads ("19 Dec 2026, 14:05"). */
  formatWhen(iso: string): string;
  /** The font classes of the page, for the print frame (app/fonts). */
  fontClass?: string;
}

const BLOCK = "rounded-lg border border-border bg-card p-4 sm:p-6";
const CELL = "py-1 pe-2 align-top";

/** Who typed a part and when, as a time that still reads right on paper. */
function TypedBy({ row, part, formatWhen }: { row: DrugSheetRowView; part: SheetPart; formatWhen(iso: string): string }) {
  const stamp = partStamp(row, part);
  if (!stamp.at) return null;
  return (
    <div className="text-xs" data-typed-by={part}>
      {stamp.byName ? <bdi>{stamp.byName}</bdi> : null}
      {stamp.byName ? " · " : null}
      <time dateTime={stamp.at}>{formatWhen(stamp.at)}</time>
    </div>
  );
}

/** The page: white paper and black text on screen and in print, whatever the theme. */
export const NeededListSheet = React.forwardRef<HTMLDivElement, NeededListSheetProps>(function NeededListSheet({ mission, rows, now, formatWhen, fontClass = "" }, ref) {
  const reader = currentI18n();
  const needed = neededRows(rows);
  return (
    <div ref={ref} lang={reader.lang} dir={reader.dir} className={`bg-white p-4 text-black print-paper ${fontClass}`} data-needed-list-sheet>
      <h2 className="text-lg font-semibold">
        <bdi>{t("Needed drugs: {mission}", { mission: mission.name })}</bdi>
      </h2>
      <p className="text-sm" data-needed-list-when>
        {t("As the sheet stood on {when}.", { when: formatWhen(now.toISOString()) })}
      </p>
      <p className="text-sm" data-needed-list-sentence>
        {t("Every number here was typed by a person. The app works out one thing: on a row with both numbers, how many more are needed than are on site. Nothing is added up.")}
      </p>
      <p className="mb-2 text-sm" data-beta-note>
        {shown(ANESTHESIA_BETA_NOTE)}
      </p>
      {needed.length === 0 ? (
        <p className="text-sm" data-needed-list-empty>
          {t("No row of the sheet is ticked as needed.")}
        </p>
      ) : (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-black text-start">
              {[t("Drug"), t("Needed"), t("On site"), t("Note")].map((title) => (
                <th key={title} className="py-1 pe-2 text-start">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {needed.map((row) => {
              return (
                <tr key={row.id} className="border-b border-neutral-300 align-top" data-needed-list-row={row.id}>
                  <td className={`${CELL} font-medium`}>
                    <bdi>{row.name}</bdi>
                    {row.strength ? (
                      <>
                        {" "}
                        <span className="font-normal">
                          <Clinical>{row.strength}</Clinical>
                        </span>
                      </>
                    ) : null}
                  </td>
                  <td className={CELL}>
                    <bdi>{partValueWords("needed", { ...row, unit: row.amountUnit })}</bdi>
                    <TypedBy row={row} part="needed" formatWhen={formatWhen} />
                    <ShortByLine row={row} now={now} onPaper />
                  </td>
                  <td className={CELL}>
                    <bdi>{partValueWords("on_site", { ...row, unit: row.amountUnit })}</bdi>
                    <TypedBy row={row} part="on_site" formatWhen={formatWhen} />
                  </td>
                  <td className="py-1 align-top">{row.note ? <bdi>{row.note}</bdi> : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
});

export interface NeededListViewProps extends NeededListSheetProps {
  sheetRef?: React.Ref<HTMLDivElement>;
  on: { print(): void; saveFile(): void; close(): void };
}

/** The list with its three buttons. Drawn for everyone who reads the sheet. */
export function NeededListView({ sheetRef, on, ...sheet }: NeededListViewProps) {
  const recordOn = useModule(ANESTHESIA_RECORD_MODULE);
  if (!recordOn) return null;
  return (
    <section className={BLOCK} aria-labelledby="needed-list-title" data-block="needed-list">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading level={2} role="cardTitle" id="needed-list-title">
          {t("The list to pack from")}
        </Heading>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" intent="primary" onClick={on.print} data-needed-list-print>
            {t("Print")}
          </Button>
          <Button type="button" size="sm" intent="outline" onClick={on.saveFile} data-needed-list-file>
            {t("Save as a CSV file")}
          </Button>
          <Button type="button" size="sm" intent="outline" onClick={on.close} data-needed-list-close>
            {t("Back to the sheet")}
          </Button>
        </div>
      </div>
      <Text role="caption" tone="muted" className="mt-2">
        {t("The rows ticked as needed, as the sheet stands now. In the file a number and its unit are in columns of their own.")}
      </Text>
      <div className="mt-3 overflow-x-auto rounded-md border border-border">
        <NeededListSheet ref={sheetRef} {...sheet} />
      </div>
    </section>
  );
}

/** Hands the file to the browser as a download. The byte order mark lets a spreadsheet read names in any script. */
function downloadCsv(fileName: string, csv: string) {
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** The list with its print and its file. Both are made in the browser from the rows given. */
export function NeededListPanel({ onClose, ...sheet }: NeededListSheetProps & { onClose(): void }) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const print = useReactToPrint({
    contentRef: sheetRef,
    documentTitle: neededCsvFileName(sheet.mission.name).replace(/\.csv$/, ""),
    pageStyle: "@page { size: auto; margin: 12mm; }\nbody { background: #fff; }",
  });
  const { rows, mission } = sheet;
  const saveFile = useCallback(() => downloadCsv(neededCsvFileName(mission.name), neededCsv(rows)), [rows, mission.name]);
  return <NeededListView {...sheet} sheetRef={sheetRef} on={{ print: () => print(), saveFile, close: onClose }} />;
}

export default NeededListView;
