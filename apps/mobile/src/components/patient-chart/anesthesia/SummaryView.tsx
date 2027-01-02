// apps/mobile/src/components/patient-chart/anesthesia/SummaryView.tsx
// The summary: the record read top to bottom, the totals, the controlled-drug log, the Missing
// list, what the server refused, and Sign record.
//
// The Missing list is worked out from the case's staffing mode and monitors
// (@firstline/shared/anesthesia missing.ts), plus the note after and the controlled-drug log.
// It lists gaps; it never judges a value. A correction strikes an entry through and keeps it:
// nothing here deletes (plan D8). Signing goes to the server as a change of the case; after it
// the record takes late entries only ("Add a late note").
//
// The case's paper pages (round 2, D12) are handed in by the case screen (PaperPagePanel), as the
// web's record view is handed them: they are the chart's photos, and this view reads no photo.
// They sit just above the signature, as on the web.
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Dialog, DialogContent } from '../../ui/Dialog';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import type { ChartFacts } from '../../../hooks/useAnesthesiaCase';
import {
  DRAFT_LABEL,
  DRIP_TOTAL_KEY_LINE,
  MONITORS,
  NO_SEPARATE_WATCHER,
  afterLines,
  dripsWithNoStop,
  formatClock,
  formatDay,
  missingList,
  skippedAndNotDone,
  staffingLabelOfCase,
  stepLabel,
  type CaseHandoff,
  type CaseInfusionStep,
  type CaseRecord,
  type CaseStaffRole,
  type CaseTemplate,
  type DrugMark,
  type LimitTable,
  type MissingItem,
  type ShortCaseLines,
} from '@firstline/shared/anesthesia';
import type { MarkerOfPerson } from '@firstline/shared/my-cases';
import { weightLine } from '../../../utils/anesthesia/chartFacts';
import { dripSummaries } from '../../../utils/anesthesia/drips';
import { afterMissing } from '../../../utils/anesthesia/after';
import { controlledLineText, controlledMissing, type ControlledLine } from '../../../utils/anesthesia/controlledDrugs';
import { CONTROLLED_MARKS_NOTE } from '../../../utils/anesthesia/lists';
import { replaceFormFor, type PhoneLine, type ReplaceForm } from '../../../utils/anesthesia/recordView';
import { staffingAsStored, toAnesCase, type PhoneCase, type PhoneEvent, type PhoneStaff } from '../../../utils/anesthesia/rows';
import {
  FEATURE_OFF,
  FEATURE_OFF_NOTICE,
  canSendAgain,
  canSendAsLateEntry,
  unsentLine,
  type UnsentChange,
} from '../../../utils/anesthesia/unsent';
import { EmergencyManualEntry } from './EmergencyManualEntry';
import { CaseLimitCheck } from './LimitCheck';
import { TotalsBlock } from './NowView';
import { plural, t } from '@firstline/shared/i18n';
import { scrollsUpright } from '../../../i18n/neverMirrors';
import { recordWord, said, screenReader } from '../../../utils/anesthesia/reader';
import { SHORT_NOT_CHARTED, SHORT_NOT_RECORDED, shortMissingNoteValue } from '../../../utils/anesthesia/shortCase';
import { BetaBadge, BigButton, BulletLine, SectionLabel } from './parts';

const ROLE_LABELS: Record<CaseStaffRole, string> = {
  surgeon: 'Surgeon',
  anesthesia_provider: 'Anesthesia provider',
  watcher: 'Watching the patient',
  supervisor: 'Supervising',
  nurse: 'Nurse',
};

/** "Anesthesia provider: Yusuf Karimi (until 14:40)": a person who left the case stays listed. */
function staffLine(s: PhoneStaff): string {
  const role = recordWord(ROLE_LABELS[s.role]);
  const name = s.userId ? s.name : t('{name} (name typed)', { name: s.name });
  return s.untilAt
    ? t('{role}: {name} ({from} to {until})', { role, name, from: formatClock(s.fromAt), until: formatClock(s.untilAt) })
    : `${role}: ${name}`;
}

const NO_STEPS: readonly CaseInfusionStep[] = [];
const NO_HANDOFFS: readonly CaseHandoff[] = [];

export const SummaryView: React.FC<{
  anesCase: PhoneCase;
  template: CaseTemplate;
  /** True while the template is a built-in starter (a draft). */
  templateIsDraft: boolean;
  staff: PhoneStaff[];
  record: CaseRecord;
  /** The marks of the drug list in use (lists.drugMarks), for the Missing list's antibiotic line. */
  drugs: readonly DrugMark[];
  afterNotes: readonly PhoneEvent[];
  lines: readonly PhoneLine[];
  controlled: readonly ControlledLine[];
  /** True while the controlled marks are the built-in ones (a draft). */
  controlledIsDraft: boolean;
  unsent: readonly UnsentChange[];
  facts: ChartFacts;
  nowMs: number;
  limitTable?: LimitTable | null;
  /** False while someone else charts, or for an account that may only read. */
  canChart: boolean;
  /** True while the server does not have the case itself: it can't be signed yet. */
  caseHeld?: boolean;
  onStrike: (line: PhoneLine) => Promise<void>;
  /** Strike and chart the right entry in one step: opens the form of that kind. */
  onReplace: (line: PhoneLine, form: ReplaceForm) => void;
  onSign: () => Promise<void>;
  onControlledDrug: () => void;
  onLateNote: () => void;
  onSendAgain: (changes: readonly UnsentChange[], asLateEntry: boolean) => Promise<void>;
  /** Round 2: the case's drip entries, struck ones included. */
  infusionSteps?: readonly CaseInfusionStep[];
  /** Round 2: where the patient went and who took over, struck ones included. */
  handoffs?: readonly CaseHandoff[];
  /** The markers of the case's mission, for a lead's label after a receiver's name. A label only. */
  leads?: readonly MarkerOfPerson[] | null;
  /** Round 2: the case's paper pages (PaperPagePanel). Left out: no such part is drawn. */
  paperPages?: React.ReactNode;
  /**
   * Round 2: a short case (utils/anesthesia/shortCase.ts). Its facts take the place of the
   * technique, the template and the staffing, no monitors are listed, and the Missing list is
   * the short one, handed in. Left out: an operation, drawn as it always was.
   */
  short?: { facts: ShortCaseLines; missing: readonly MissingItem[] } | null;
  /** Drawn under the header box: the short case's buttons. */
  actions?: React.ReactNode;
  /** Drawn just above the signature: the short case's Finish. */
  beforeSign?: React.ReactNode;
}> = ({
  anesCase,
  template,
  templateIsDraft,
  staff,
  record,
  drugs,
  afterNotes,
  lines,
  controlled,
  controlledIsDraft,
  unsent,
  facts,
  nowMs,
  limitTable = null,
  canChart,
  caseHeld = false,
  onStrike,
  onReplace,
  onSign,
  onControlledDrug,
  onLateNote,
  onSendAgain,
  infusionSteps = NO_STEPS,
  handoffs = NO_HANDOFFS,
  leads = null,
  paperPages,
  short = null,
  actions,
  beforeSign,
}) => {
  const colors = useThemeColors();
  const [strikeTarget, setStrikeTarget] = useState<PhoneLine | null>(null);
  const [signOpen, setSignOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const signed = anesCase.status === 'signed';
  // A short case is asked its own four things and nothing else of the full list. Both kinds
  // list a drip with no stop once the case is over (shared dripsWithNoStop): a gap, never filled in.
  const missing = short ? [
    ...short.missing.map((m) => ({ key: m.key, text: said(m.text) })),
    ...dripsWithNoStop({ record, infusionSteps, signed }, screenReader()),
  ] : [
    ...missingList({ anesCase: toAnesCase(anesCase), template, record, drugs, weightKg: facts.weight?.kg ?? null, nowMs, infusionSteps, signed }, screenReader()),
    ...afterMissing(record, afterNotes, { handoffs }),
    ...controlledMissing(controlled),
  ];
  const skipped = skippedAndNotDone(template, record, anesCase.skippedSteps);
  const drips = dripSummaries(infusionSteps);
  const went = afterLines(handoffs, leads);
  const featureOff = unsent.some((u) => u.code === FEATURE_OFF);
  const again = unsent.filter(canSendAgain);
  const late = unsent.filter(canSendAsLateEntry);
  const replaceForm = strikeTarget ? replaceFormFor(strikeTarget) : null;

  const box = [styles.box, { backgroundColor: colors.surface, borderColor: colors.border }];
  const text = [styles.text, { color: colors.text }];
  const muted = [styles.text, { color: colors.textSecondary }];

  const run = async (work: () => Promise<void>, fallback: string) => {
    setError(null);
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const confirmStrike = async () => {
    const target = strikeTarget;
    setStrikeTarget(null);
    if (target) await run(() => onStrike(target), t("Couldn't strike the entry."));
  };

  const confirmSign = async () => {
    setSignOpen(false);
    await run(onSign, t("Couldn't sign the record."));
  };

  const upright = scrollsUpright();
  return (
    <ScrollView
      // Right to left, a mirrored scroll view loses its content after a redraw (i18n/neverMirrors.ts).
      style={upright?.outer}
      contentContainerStyle={upright ? [styles.content, upright.inner] : styles.content}
      testID="anesthesia-summary-view"
    >
      <EmergencyManualEntry row testID="anesthesia-summary-emergency-manual" />
      <View style={box}>
        <Text style={[styles.title, { color: colors.text }]}>{`${facts.initials} · ${anesCase.operation}`}</Text>
        {short ? (
          <View testID="anesthesia-short-facts">
            <View style={styles.badgeRow}>
              <Text style={text}>{t('Short case: {kind}', { kind: recordWord(short.facts.kind) })}</Text>
              <BetaBadge testID="anesthesia-short-badge" />
            </View>
            <Text style={text}>{formatDay(anesCase.createdAt)}</Text>
            <Text style={text}>{t('Where: {where}', { where: short.facts.where ?? said(SHORT_NOT_RECORDED) })}</Text>
            <Text style={text}>{t('Started: {time}', { time: short.facts.started ?? said(SHORT_NOT_CHARTED) })}</Text>
            <Text style={text}>{t('Ended: {time}', { time: short.facts.ended ?? said(SHORT_NOT_CHARTED) })}</Text>
          </View>
        ) : (
          <>
        {/* "Surgeon-led" alone when nobody separate watched; the sentence saying so is below. */}
        <Text style={text} testID="anesthesia-summary-staffing">
          {`${formatDay(anesCase.createdAt)} · ${staffingLabelOfCase(staffingAsStored(anesCase), screenReader())}`}
        </Text>
        <Text style={text}>{t('Technique: {technique}', { technique: recordWord(anesCase.technique) })}</Text>
        <Text style={text}>
          {templateIsDraft
            ? t('Template: {name} ({draft})', { name: recordWord(template.name), draft: recordWord(DRAFT_LABEL) })
            : t('Template: {name}', { name: recordWord(template.name) })}
        </Text>
          </>
        )}
        <Text style={text}>{t('Weight: {weight}', { weight: weightLine(facts.weight, nowMs) })}</Text>
        <Text style={text}>{facts.allergies}</Text>
        {staff.map((s) => (
          <Text key={s.id} style={text}>{staffLine(s)}</Text>
        ))}
        {anesCase.noSeparateWatcher ? (
          <Text style={[styles.plain, { color: colors.text, borderColor: colors.borderStrong }]}>{recordWord(NO_SEPARATE_WATCHER)}</Text>
        ) : null}
        <Text style={muted}>{`Started by ${anesCase.createdByName}`}</Text>
      </View>

      {actions}

      {unsent.length > 0 ? (
        <View style={[styles.box, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderStrong }]} testID="anesthesia-unsent">
          <Text style={[styles.heading, { color: colors.text }]}>{`Not on the server (${unsent.length})`}</Text>
          <Text style={text}>
            {featureOff
              ? said(FEATURE_OFF_NOTICE)
              : 'The server did not take these. They are kept on this phone and shown on this record; nothing is lost.'}
          </Text>
          {unsent.map((u) => (
            <BulletLine key={u.id} style={text}>{unsentLine(u)}</BulletLine>
          ))}
          {again.length > 0 ? (
            <BigButton
              label={busy ? 'Sending…' : 'Send again'}
              variant="outline"
              compact
              disabled={busy}
              onPress={() => void run(() => onSendAgain(again, false), t("Couldn't send again."))}
              testID="anesthesia-send-again"
            />
          ) : null}
          {late.length > 0 ? (
            <BigButton
              label={plural(late.length, { one: 'Send as a late entry', other: 'Send # as late entries' })}
              variant="outline"
              compact
              disabled={busy}
              onPress={() => void run(() => onSendAgain(late, true), t("Couldn't send again."))}
              testID="anesthesia-send-late"
            />
          ) : null}
        </View>
      ) : null}

      {short ? null : (
      <View style={box}>
        <Text style={[styles.heading, { color: colors.text }]}>Monitors</Text>
        {MONITORS.map((m) => {
          const state = anesCase.monitors[m.key];
          return (
            <Text key={m.key} style={text}>
              {state.inUse
                ? t('{monitor}: in use', { monitor: recordWord(m.label) })
                : state.reason
                  ? t('{monitor}: not in use ({reason})', { monitor: recordWord(m.label), reason: recordWord(state.reason) })
                  : t('{monitor}: not in use (no reason given)', { monitor: recordWord(m.label) })}
            </Text>
          );
        })}
      </View>
      )}

      <TotalsBlock record={record} />
      {drips.length > 0 ? (
        <View style={box} testID="anesthesia-summary-drips">
          <Text style={[styles.heading, { color: colors.text }]}>Drips</Text>
          {drips.map((drip) => (
            <View key={drip.id} style={styles.controlled}>
              <Text style={[styles.text, styles.strong, { color: colors.text }]}>{drip.title}</Text>
              {drip.lines.map((line, i) => (
                <Text key={`${i}:${line}`} style={text}>{line}</Text>
              ))}
            </View>
          ))}
          <Text style={muted}>{DRIP_TOTAL_KEY_LINE}</Text>
        </View>
      ) : null}
      {went.all.length > 0 ? (
        <View style={box} testID="anesthesia-summary-handoff">
          <Text style={[styles.heading, { color: colors.text }]}>After the case</Text>
          {went.all.map((h) => (
            <Text key={h.id} style={text}>{`${h.time}  ${h.text} (${h.by})`}</Text>
          ))}
        </View>
      ) : null}
      <CaseLimitCheck table={limitTable} doses={record.doses} weightKg={facts.weight?.kg ?? null} infusionSteps={infusionSteps} />

      <View style={box} testID="anesthesia-controlled-drugs">
        <Text style={[styles.heading, { color: colors.text }]}>Controlled drugs</Text>
        {controlled.length === 0 ? (
          <Text style={text}>No controlled drug given or logged.</Text>
        ) : (
          controlled.map((line) => (
            <View key={line.key} style={styles.controlled}>
              <Text style={[styles.text, styles.strong, { color: colors.text }]}>{line.drug}</Text>
              <Text style={text}>{controlledLineText(line)}</Text>
            </View>
          ))
        )}
        <Text style={muted}>Given is added up from the doses on this record. It is never typed twice.</Text>
        {controlled.some((line) => line.drip) ? (
          <Text style={muted}>A drip's total is the one a person entered, in its own unit. It is not added to given.</Text>
        ) : null}
        <Text style={muted}>{`${said(CONTROLLED_MARKS_NOTE)}${controlledIsDraft ? ` ${recordWord(DRAFT_LABEL)}.` : ''}`}</Text>
        {canChart ? (
          <BigButton
            label="Log drawn up or wasted"
            variant="outline"
            compact
            onPress={onControlledDrug}
            testID="anesthesia-log-controlled"
          />
        ) : null}
      </View>

      <View style={box} testID="anesthesia-missing">
        <Text style={[styles.heading, { color: colors.text }]}>{`Missing (${missing.length})`}</Text>
        {missing.length === 0 ? (
          <Text style={text}>Nothing is missing from the record.</Text>
        ) : (
          missing.map((m) => (
            <BulletLine key={m.key} style={text}>{m.text}</BulletLine>
          ))
        )}
        {skipped.length > 0 ? (
          <Text style={muted}>{t('Skipped: {steps}', { steps: skipped.map((s) => recordWord(stepLabel(s))).join(', ') })}</Text>
        ) : null}
        {short ? (
          <Text style={muted} testID="anesthesia-short-missing-note">{t("The short case's list: {note}.", { note: shortMissingNoteValue() })}</Text>
        ) : null}
      </View>

      <SectionLabel hint="Oldest first. A struck entry stays on the record.">The record</SectionLabel>
      <View style={box} testID="anesthesia-record-lines">
        {lines.length === 0 ? <Text style={muted}>Nothing charted yet.</Text> : null}
        {lines.map((l) => (
          <View key={`${l.table}-${l.id}`} style={[styles.line, { borderBottomColor: colors.border }]}>
            <View style={styles.lineBody}>
              <Text style={[styles.lineTime, { color: colors.textSecondary }]}>{l.time}</Text>
              <Text
                style={[styles.text, { color: l.struck ? colors.textSecondary : colors.text }, l.struck && styles.struck]}
              >
                {l.text}
              </Text>
              <Text style={[styles.lineBy, { color: colors.textSecondary }]}>
                {l.struckNote ? `${l.by} · ${l.struckNote}` : l.by}
              </Text>
              {l.marks.length > 0 ? (
                <View style={styles.marks}>
                  {l.marks.map((m) => (
                    <Text key={m} style={[styles.mark, { color: colors.text, borderColor: colors.borderStrong }]}>{m}</Text>
                  ))}
                </View>
              ) : null}
            </View>
            {!l.struck && !signed && canChart && l.table !== 'charting' ? (
              <BigButton label="Strike" variant="outline" compact onPress={() => setStrikeTarget(l)} />
            ) : null}
          </View>
        ))}
      </View>

      {paperPages}

      {error ? (
        <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert">{error}</Text>
      ) : null}

      {beforeSign}

      {signed ? (
        <View style={box} testID="anesthesia-signed">
          <Text style={[styles.heading, { color: colors.text }]}>Signed</Text>
          <Text style={text}>
            {`${anesCase.signedByName ?? ''} · ${formatDay(anesCase.signedAt)} ${formatClock(anesCase.signedAt)}`}
          </Text>
          <Text style={muted}>
            A signed record is closed. Nothing on it can be struck; anything added now is a late entry, marked as entered after the signature.
          </Text>
          {canChart ? (
            <BigButton label="Add a late note" variant="outline" compact onPress={onLateNote} testID="anesthesia-add-late-note" />
          ) : null}
        </View>
      ) : canChart && caseHeld ? (
        <Text style={muted} testID="anesthesia-sign-waits">
          This case is not on the server, so it can't be signed yet. Send it again first.
        </Text>
      ) : canChart ? (
        <BigButton label="Sign record" onPress={() => setSignOpen(true)} disabled={busy} testID="anesthesia-sign-record" />
      ) : null}

      {/* The dialogs lay out their own text: the shared DialogTitle and DialogDescription clip. */}
      <Dialog open={strikeTarget !== null} onOpenChange={(open) => !open && setStrikeTarget(null)}>
        <DialogContent size="md" scrollable={false} onClose={() => setStrikeTarget(null)}>
          <Text style={[styles.dialogTitle, { color: colors.text }]} accessibilityRole="header">Strike this entry?</Text>
          <Text style={[styles.dialogEntry, { color: colors.text, borderColor: colors.border }]}>
            {`${strikeTarget?.time ?? ''}\n${strikeTarget?.text ?? ''}`}
          </Text>
          <Text style={[styles.text, { color: colors.text }]}>
            It stays on the record, struck through, with your name and the time. It no longer counts in totals or timers.
          </Text>
          <View style={styles.dialogButtons}>
            <BigButton label="Keep it" variant="outline" compact onPress={() => setStrikeTarget(null)} style={styles.dialogButton} />
            <BigButton label="Strike it" compact onPress={() => void confirmStrike()} style={styles.dialogButton} testID="anesthesia-confirm-strike" />
            {replaceForm ? (
              <BigButton
                label="Strike and chart the right one"
                variant="outline"
                compact
                onPress={() => {
                  const target = strikeTarget;
                  setStrikeTarget(null);
                  if (target) onReplace(target, replaceForm);
                }}
                style={styles.dialogButton}
                testID="anesthesia-strike-and-replace"
              />
            ) : null}
          </View>
        </DialogContent>
      </Dialog>

      <Dialog open={signOpen} onOpenChange={setSignOpen}>
        <DialogContent size="md" scrollable={false} onClose={() => setSignOpen(false)}>
          <Text style={[styles.dialogTitle, { color: colors.text }]} accessibilityRole="header">Sign record</Text>
          <Text style={[styles.text, { color: colors.text }]}>
            {missing.length === 0
              ? t('Nothing is missing.')
              : plural(missing.length, { one: '# thing is missing. The record can still be signed.', other: '# things are missing. The record can still be signed.' })}
          </Text>
          <Text style={[styles.text, styles.dialogPara, { color: colors.text }]}>
            Signing closes the record under your name. After that nothing can be struck, and anything added is a late entry.
          </Text>
          <View style={styles.dialogButtons}>
            <BigButton label="Not yet" variant="outline" compact onPress={() => setSignOpen(false)} style={styles.dialogButton} />
            <BigButton label="Sign" compact onPress={() => void confirmSign()} style={styles.dialogButton} testID="anesthesia-confirm-sign" />
          </View>
        </DialogContent>
      </Dialog>
    </ScrollView>
  );
};

const BODY_LINE = Math.round(typography.fontSize.md * 1.25);

const styles = StyleSheet.create({
  // The short case's kind with the record's badge beside it; the badge wraps under long words.
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.huge,
  },
  box: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: 2,
  },
  title: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
  },
  heading: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.bold,
    marginBottom: 2,
  },
  text: {
    fontSize: typography.fontSize.md,
    // A whole number of points per line. Without it a line that wraps can get a box a fraction
    // too short for its second line, and the text is cut off at the edge instead of wrapping.
    lineHeight: BODY_LINE,
  },
  strong: {
    fontWeight: typography.fontWeight.semibold,
  },
  controlled: {
    paddingVertical: spacing.xs,
  },
  plain: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  lineBody: {
    flex: 1,
  },
  lineTime: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontVariant: ['tabular-nums'],
  },
  lineBy: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
  },
  marks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 2,
  },
  mark: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  dialogTitle: {
    fontSize: typography.fontSize.xl,
    lineHeight: Math.round(typography.fontSize.xl * 1.25),
    fontWeight: typography.fontWeight.bold,
    // Room for the dialog's close button at the top right.
    paddingRight: spacing.xxl,
    marginBottom: spacing.md,
  },
  dialogEntry: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontWeight: typography.fontWeight.semibold,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  dialogPara: {
    marginTop: spacing.sm,
  },
  dialogButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  dialogButton: {
    flexGrow: 1,
  },
});
