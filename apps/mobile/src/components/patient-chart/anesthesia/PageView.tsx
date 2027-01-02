// apps/mobile/src/components/patient-chart/anesthesia/PageView.tsx
// During, the page: the paper anesthesia record's layout (plan, Screens; research/02 section 6).
// Time runs across in 5-minute columns; drug rows on top with totals at the right; the
// pressure-and-pulse graph in the middle on a scale of 20 to 200; events below.
//
// The iPhone build is upright only (plan F26), so on a phone this is a view that scrolls
// sideways between a fixed label column and a fixed totals column. A wider screen (a tablet)
// gets wider columns that fill the width. Orientation settings are not touched.
//
// The grid is a page, so its text keeps to the grid: cell text grows only a little with the
// phone's text size, or rows and columns would stop lining up. The event list under the grid
// is ordinary text and grows freely.
//
// A drip (round 2) is a row of its own, as on the web's page: a line from its start to its
// stop, or to now while it runs, with the rate written as typed where it was set and the total
// a person entered at the right. A drip's rates are written one under the other, each on a
// line of its own, so two set a minute apart can both be read; the row is one line taller for
// each further rate (utils/anesthesia/pageDrips.ts). The line is the same whatever the rate: nothing is worked out
// from it, and no colour follows it. A record without a drip draws what it drew before.
//
// A row's name is never cut and is not broken inside a word while the row can grow instead: the
// phone says how it laid the name out, and a name that was broken or cut gets the whole width
// of its column, its unit under it, and a taller row (utils/anesthesia/pageLabels.ts).
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { keepsLtr, scrollsUpright } from '../../../i18n/neverMirrors';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent, type NativeSyntheticEvent, type TextLayoutEventData } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import { COLUMN_MIN, GRAPH_LINES, MINUTE_MS, buildPage, type PageDripRow, type PageRow } from '@firstline/shared/anesthesia';
import type { CaseInfusionStep, CaseRecord } from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { RATE_GAP, dripBar, dripRowHeight, rateTop, type DripBar } from '../../../utils/anesthesia/pageDrips';
import { labelNeedsRoom, labelParts, labelRowHeight } from '../../../utils/anesthesia/pageLabels';
import { screenReader } from '../../../utils/anesthesia/reader';
import { VitalsMarks, yFor } from './VitalsMarks';

const LABEL_WIDTH = 104;
const TOTAL_WIDTH = 72;
const MIN_COLUMN_WIDTH = 46;
const ROW_HEIGHT = 34;
const HEADER_HEIGHT = 30;
const GRAPH_HEIGHT = 230;
const GRAPH_PAD = 10;
const EVENT_ROW_HEIGHT = 58;
/** Grid text may grow this much with the phone's text size and no more. */
const GRID_FONT_SCALE = 1.25;

/**
 * A row's name in the left column. A name that ends in its unit, "Ketamine (mg)", is drawn in
 * two parts, so a long drug name cannot hide what its numbers are counted in: the unit is never
 * cut. The name is not cut either: when the phone says it broke the name inside a word or cut
 * it short (`onNeedsRoom`), the page draws it again with `roomy`: the unit under the name, the
 * name on the whole width with as many lines as it takes, and the row as tall as that
 * (`onHeight`).
 */
const RowLabel: React.FC<{
  label: string;
  color: string;
  roomy: boolean;
  onNeedsRoom: (label: string) => void;
  onHeight: (label: string, height: number) => void;
}> = ({ label, color, roomy, onNeedsRoom, onHeight }) => {
  const { name, unit } = labelParts(label);
  const laidOut = (e: NativeSyntheticEvent<TextLayoutEventData>) => {
    if (!roomy && labelNeedsRoom(name, (e.nativeEvent?.lines ?? []).map((l) => l.text))) onNeedsRoom(label);
  };
  const measured = (e: LayoutChangeEvent) => {
    if (roomy) onHeight(label, e.nativeEvent.layout.height);
  };
  if (unit === null) {
    return (
      <Text style={[styles.sideText, { color }]} maxFontSizeMultiplier={GRID_FONT_SCALE} numberOfLines={roomy ? undefined : 2} onTextLayout={laidOut} onLayout={measured}>
        {label}
      </Text>
    );
  }
  return (
    <View style={roomy ? styles.labelPartsRoomy : styles.labelParts} accessible accessibilityLabel={label} onLayout={measured}>
      <Text style={[styles.sideText, styles.labelName, { color }]} maxFontSizeMultiplier={GRID_FONT_SCALE} numberOfLines={roomy ? undefined : 2} onTextLayout={laidOut}>
        {name}
      </Text>
      <Text style={[styles.sideText, roomy ? styles.labelUnitRoomy : styles.labelUnit, { color }]} maxFontSizeMultiplier={GRID_FONT_SCALE} numberOfLines={1} testID="anesthesia-page-row-unit">
        {unit}
      </Text>
    </View>
  );
};

/** A drip's line: its weight, how far above the row's lower edge it sits, and the height of an upright at an end. */
const DRIP_LINE = 2;
const DRIP_LINE_BOTTOM = 5;
const DRIP_CAP = 8;

type RowKind =
  | { kind: 'header' }
  | { kind: 'section'; title: string }
  | { kind: 'row'; row: PageRow }
  | { kind: 'drip'; row: PageDripRow; bar: DripBar }
  /** The Drugs part has no row: it says so. */
  | { kind: 'none' }
  | { kind: 'graph' }
  | { kind: 'events' };

const NO_STEPS: readonly CaseInfusionStep[] = [];

/** Text rows grow with the (capped) text size so two lines of a label still fit; the graph doesn't. */
const rowHeight = (r: RowKind, scale: number) => {
  if (r.kind === 'graph') return GRAPH_HEIGHT;
  // A drip's row holds one line per rate, so that no rate is written over another.
  if (r.kind === 'drip') return dripRowHeight(r.bar.marks.length, ROW_HEIGHT, scale);
  const base = r.kind === 'header' ? HEADER_HEIGHT : r.kind === 'events' ? EVENT_ROW_HEIGHT : r.kind === 'section' ? 22 : ROW_HEIGHT;
  return Math.round(base * scale);
};

export const PageView: React.FC<{
  record: CaseRecord;
  nowMs: number;
  /** Round 2: the case's drip entries, struck ones included. None: no drip row is drawn. */
  infusionSteps?: readonly CaseInfusionStep[];
}> = ({ record, nowMs, infusionSteps = NO_STEPS }) => {
  const colors = useThemeColors();
  const [width, setWidth] = useState(0);
  const textScale = Math.min(Math.max(useWindowDimensions().fontScale, 1), GRID_FONT_SCALE);
  // Names the phone broke inside a word or cut short, and how tall each is now that it has room.
  // Kept by the name itself: the same name is laid out the same way in any row.
  const [roomyLabels, setRoomyLabels] = useState<Readonly<Record<string, number | null>>>({});
  const needsRoom = useCallback((label: string) => setRoomyLabels((now) => (label in now ? now : { ...now, [label]: null })), []);
  const labelHeight = useCallback(
    (label: string, height: number) => setRoomyLabels((now) => (now[label] === height ? now : { ...now, [label]: height })),
    [],
  );
  // A row whose name was given room is as tall as its name, in all three columns alike.
  const heightOf = (r: RowKind) =>
    r.kind === 'row' || r.kind === 'drip' ? labelRowHeight(rowHeight(r, textScale), roomyLabels[r.row.label]) : rowHeight(r, textScale);
  const scroller = useRef<ScrollView>(null);
  // Rebuilt when an entry is added or a new 5-minute column starts, not every second.
  const columnTick = Math.floor(nowMs / (COLUMN_MIN * 60_000));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const page = useMemo(() => buildPage(record, nowMs, infusionSteps, screenReader()), [record, infusionSteps, columnTick]);
  const dripRows = page.dripRows ?? [];

  const count = page.columns.length;
  const room = Math.max(0, width - LABEL_WIDTH - TOTAL_WIDTH);
  const minColumn = Math.round(MIN_COLUMN_WIDTH * textScale);
  const columnWidth = Math.max(minColumn, count > 0 ? Math.floor(room / count) : minColumn);
  const gridWidth = columnWidth * count;
  const pxPerMinute = columnWidth / COLUMN_MIN;

  const rows: RowKind[] = [{ kind: 'header' }];
  rows.push({ kind: 'section', title: t('Drugs') });
  page.drugRows.forEach((row) => rows.push({ kind: 'row', row }));
  // Said under Drugs, where it is true: a page can have a drip and still no dose.
  if (page.drugRows.length === 0) rows.push({ kind: 'none' });
  if (dripRows.length > 0) {
    rows.push({ kind: 'section', title: t('Drips') });
    // A line from the start to the stop, or to now while the drip runs. Its place, weight
    // and colour are the same whatever the rate.
    const grid = { columnWidth, columns: count, nowMinute: (nowMs - page.columns[0].startMs) / MINUTE_MS };
    dripRows.forEach((row) => rows.push({ kind: 'drip', row, bar: dripBar(row, grid) }));
  }
  if (page.fluidRows.length > 0) {
    rows.push({ kind: 'section', title: t('Fluids and losses') });
    page.fluidRows.forEach((row) => rows.push({ kind: 'row', row }));
  }
  rows.push({ kind: 'section', title: t('Pressure and pulse') });
  rows.push({ kind: 'graph' });
  page.numberRows.forEach((row) => rows.push({ kind: 'row', row }));
  rows.push({ kind: 'section', title: t('Events') });
  rows.push({ kind: 'events' });

  const line = { borderColor: colors.borderDark };
  const cellText = [styles.cellText, { color: colors.text }];

  return (
    <ScrollView contentContainerStyle={styles.content} testID="anesthesia-page-view">
      <View
        // The page never mirrors. The graph is drawn from the left edge (x is minutes), so in a
        // right-to-left run a mirrored time header put every pressure and pulse mark under the
        // wrong time. Left to right in every language, as on the paper form.
        style={[styles.sheet, { borderColor: colors.borderStrong, backgroundColor: colors.surface }, keepsLtr()]}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        {/* Fixed left column: what each row is. */}
        <View style={[styles.side, styles.sideLeft, { width: LABEL_WIDTH }]}>
          {rows.map((r, i) => (
            // A section's title runs on over the grid, so its row has no edge on the right.
            <View key={i} style={[styles.sideCell, { height: heightOf(r) }, r.kind !== 'section' && r.kind !== 'none' && styles.labelCell, line]}>
              {r.kind === 'header' ? (
                <Text style={[styles.sideText, { color: colors.textSecondary }]} maxFontSizeMultiplier={GRID_FONT_SCALE}>Time</Text>
              ) : r.kind === 'section' ? (
                // A section's row is empty across the grid, so its title may run on over it.
                <Text style={[styles.sectionText, { color: colors.textSecondary }]} maxFontSizeMultiplier={GRID_FONT_SCALE} numberOfLines={1}>
                  {r.title}
                </Text>
              ) : r.kind === 'row' || r.kind === 'drip' ? (
                <RowLabel label={r.row.label} color={colors.text} roomy={r.row.label in roomyLabels} onNeedsRoom={needsRoom} onHeight={labelHeight} />
              ) : r.kind === 'none' ? (
                // The row is empty across the grid, so the sentence may run on over it, as a section's title does.
                <Text style={[styles.noneText, { color: colors.textSecondary }]} maxFontSizeMultiplier={GRID_FONT_SCALE} numberOfLines={2} testID="anesthesia-page-no-dose">
                  No dose charted yet.
                </Text>
              ) : r.kind === 'graph' ? (
                <View style={styles.axis}>
                  {GRAPH_LINES.filter((v) => v % 40 === 0).map((v) => (
                    <Text
                      key={v}
                      style={[styles.axisText, { color: colors.textSecondary, top: yFor(v, GRAPH_HEIGHT, GRAPH_PAD).y - 7 }]}
                      maxFontSizeMultiplier={GRID_FONT_SCALE}
                    >
                      {v}
                    </Text>
                  ))}
                </View>
              ) : (
                <Text style={[styles.sideText, { color: colors.textSecondary }]} maxFontSizeMultiplier={GRID_FONT_SCALE}>Marks</Text>
              )}
            </View>
          ))}
        </View>

        {/* The time grid: scrolls sideways on a phone. */}
        <ScrollView
          horizontal
          ref={scroller}
          style={[styles.scroller, scrollsUpright()?.outer]}
          showsHorizontalScrollIndicator
          onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}
          testID="anesthesia-page-scroller"
        >
          <View style={{ width: gridWidth }}>
            {rows.map((r, i) => {
              const h = heightOf(r);
              if (r.kind === 'section') return <View key={i} style={{ height: h }} />;
              if (r.kind === 'none') return <View key={i} style={{ height: h }} />;
              if (r.kind === 'drip') {
                const bar = r.bar;
                const ink = { backgroundColor: colors.text };
                return (
                  <View key={i} style={[styles.rowLine, line, { height: h, width: gridWidth }]} testID={`anesthesia-page-drip-${r.row.id}`}>
                    {bar.width > 0 ? (
                      <View style={[styles.dripLine, ink, { left: bar.left, width: bar.width }]} testID={`anesthesia-page-drip-line-${r.row.id}`} />
                    ) : null}
                    {bar.startCap ? <View style={[styles.dripCap, ink, { left: bar.left }]} /> : null}
                    {bar.stopCap ? (
                      <View style={[styles.dripCap, ink, { left: Math.max(0, bar.left + bar.width - DRIP_LINE) }]} testID={`anesthesia-page-drip-stop-${r.row.id}`} />
                    ) : null}
                    {bar.marks.map((m, n) => (
                      <Text
                        key={n}
                        // Each rate on a line of its own, at the time it was set: none is written over another.
                        style={[styles.dripRate, { color: colors.text, top: rateTop(m.line, textScale) }, m.endsAtEdge ? styles.dripRateAtEdge : { left: m.left + RATE_GAP }]}
                        maxFontSizeMultiplier={GRID_FONT_SCALE}
                        numberOfLines={1}
                      >
                        {m.text}
                      </Text>
                    ))}
                  </View>
                );
              }
              if (r.kind === 'graph') {
                return (
                  <View key={i} style={[styles.rowLine, line, { height: h }]}>
                    <Svg width={gridWidth} height={h}>
                      {page.columns.map((c) => (
                        <Line
                          key={c.index}
                          x1={c.index * columnWidth}
                          x2={c.index * columnWidth}
                          y1={0}
                          y2={h}
                          stroke={colors.borderDark}
                          strokeWidth={c.index % 3 === 0 ? 1 : 0.5}
                        />
                      ))}
                      <VitalsMarks
                        points={page.points}
                        pxPerMinute={pxPerMinute}
                        fromMinute={0}
                        height={h}
                        width={gridWidth}
                        color={colors.text}
                        gridColor={colors.borderDark}
                        size={6}
                        pad={GRAPH_PAD}
                      />
                    </Svg>
                  </View>
                );
              }
              return (
                <View key={i} style={[styles.gridRow, styles.rowLine, line, { height: h }]}>
                  {page.columns.map((c) => (
                    <View key={c.index} style={[styles.cell, line, { width: columnWidth }]}>
                      {r.kind === 'header' ? (
                        <Text style={[styles.timeText, { color: colors.text }]} maxFontSizeMultiplier={GRID_FONT_SCALE}>
                          {c.label}
                        </Text>
                      ) : r.kind === 'row' ? (
                        <Text style={cellText} maxFontSizeMultiplier={GRID_FONT_SCALE} numberOfLines={2} adjustsFontSizeToFit>
                          {r.row.cells[c.index]}
                        </Text>
                      ) : (
                        page.eventCells[c.index].slice(0, 3).map((e, n) => (
                          <Text key={n} style={[styles.markText, { color: colors.text }]} maxFontSizeMultiplier={GRID_FONT_SCALE} numberOfLines={1}>
                            {e.mark}
                          </Text>
                        ))
                      )}
                    </View>
                  ))}
                </View>
              );
            })}
          </View>
        </ScrollView>

        {/* Fixed right column: totals, as on the paper form. */}
        <View style={[styles.side, { width: TOTAL_WIDTH, borderLeftWidth: 1 }, line]}>
          {rows.map((r, i) => (
            <View key={i} style={[styles.sideCell, { height: heightOf(r) }, r.kind !== 'section' && r.kind !== 'none' && styles.rowLine, line]}>
              {r.kind === 'header' ? (
                <Text style={[styles.sideText, { color: colors.textSecondary }]} maxFontSizeMultiplier={GRID_FONT_SCALE}>Totals</Text>
              ) : r.kind === 'row' || r.kind === 'drip' ? (
                <Text style={[styles.totalText, { color: colors.text }]} maxFontSizeMultiplier={GRID_FONT_SCALE} numberOfLines={2} adjustsFontSizeToFit>
                  {r.row.total}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      </View>

      <Text style={[styles.legend, { color: colors.textSecondary }]}>
        ∨ systolic · ∧ diastolic · ● pulse · scale 20 to 200 · one column is 5 minutes
      </Text>

      <View style={[styles.events, { borderColor: colors.border }]} testID="anesthesia-page-events">
        <Text style={[styles.eventsTitle, { color: colors.text }]}>Events</Text>
        {page.events.length === 0 ? (
          <Text style={[styles.eventLine, { color: colors.textSecondary }]}>None yet.</Text>
        ) : (
          page.events.map((e, i) => (
            <Text key={i} style={[styles.eventLine, { color: colors.text }]}>{`${e.time}  ${e.mark}  ${e.label}`}</Text>
          ))
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.sm,
    paddingBottom: spacing.huge,
  },
  sheet: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    overflow: 'hidden',
  },
  side: {},
  sideLeft: {
    zIndex: 1,
  },
  sideCell: {
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  rowLine: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  labelCell: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRightWidth: 1,
  },
  sideText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
  },
  sectionText: {
    position: 'absolute',
    left: 6,
    width: 240,
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.bold,
    textTransform: 'uppercase',
  },
  noneText: {
    position: 'absolute',
    left: 6,
    width: 240,
    fontSize: typography.fontSize.sm,
  },
  labelParts: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  labelName: {
    flexShrink: 1,
  },
  labelUnit: {
    flexShrink: 0,
    marginLeft: 3,
  },
  // A name that was given room: the unit under it, so the name has the column's whole width.
  labelPartsRoomy: {
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  labelUnitRoomy: {
    flexShrink: 0,
  },
  totalText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.bold,
    textAlign: 'right',
  },
  axis: {
    flex: 1,
  },
  axisText: {
    position: 'absolute',
    right: 0,
    fontSize: typography.fontSize.xs,
    fontVariant: ['tabular-nums'],
  },
  scroller: {
    flex: 1,
  },
  gridRow: {
    flexDirection: 'row',
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 1,
  },
  cellText: {
    fontSize: typography.fontSize.sm,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  timeText: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
    fontVariant: ['tabular-nums'],
  },
  markText: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.bold,
  },
  dripLine: {
    position: 'absolute',
    bottom: DRIP_LINE_BOTTOM,
    height: DRIP_LINE,
  },
  dripCap: {
    position: 'absolute',
    bottom: DRIP_LINE_BOTTOM,
    width: DRIP_LINE,
    height: DRIP_CAP,
  },
  dripRate: {
    position: 'absolute',
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.medium,
    fontVariant: ['tabular-nums'],
  },
  dripRateAtEdge: {
    right: RATE_GAP,
  },
  legend: {
    fontSize: typography.fontSize.sm,
  },
  events: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: 2,
    marginTop: spacing.sm,
  },
  eventsTitle: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  eventLine: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontVariant: ['tabular-nums'],
  },
});
