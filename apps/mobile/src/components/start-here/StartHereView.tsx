// apps/mobile/src/components/start-here/StartHereView.tsx
// "Start here", drawn: what the steps are about (with its Beta mark and sentence when the
// feature is Beta), the numbered steps with where each thing is, and the guide's link. It draws
// whatever content it is given (startHereContent.ts), so a new kind of account needs no change
// here. It has no sheet or screen of its own: whoever shows it (Settings today) gives it a way
// back and takes the reader to a tab when a step asks for one.
//
// A step that leads to a tab shows a button; the emergency manual's step shows the same button
// as the chart's Info tab (EmergencyManualEntry), which opens Stanford's PDF in its
// own window over this page and closes back to it. Under that button stands whose manual it is,
// in the words the viewer uses. Nothing on this page charts anything, and nothing here is a
// dose, an alarm or advice.
import React from 'react';
import { Turned } from '../../i18n/Turned';
import { shown } from '../../i18n/words';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronLeft, ExternalLink } from 'lucide-react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import {
  EMERGENCY_MANUAL_CREDIT,
  EMERGENCY_MANUAL_LICENCE_LINE,
  EMERGENCY_MANUAL_NOT_OURS,
} from '../../utils/anesthesia/emergencyManual';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { EmergencyManualEntry } from '../patient-chart/anesthesia/EmergencyManualEntry';
import { betaBadgeLabelBeside } from '@firstline/shared/beta-features';
import { BetaBadge, BigButton } from '../patient-chart/anesthesia/parts';
import {
  START_HERE_GUIDE_NOTE,
  linkFor,
  type StartHereContent,
  type StartHereStep,
  type StartHereTab,
} from './startHereContent';

const Step: React.FC<{
  step: StartHereStep;
  number: number;
  isAdmin: boolean;
  onOpenTab: (tab: StartHereTab) => void;
}> = ({ step, number, isAdmin, onOpenTab }) => {
  const colors = useThemeColors();
  const link = linkFor(step, isAdmin);
  // A step whose words are marked (startHereContent.ts) is drawn in the screen's language; any
  // other step comes back as it is written.
  const text = shown(step.text);
  return (
    <View
      style={[styles.step, { backgroundColor: colors.surface, borderColor: colors.border }]}
      testID={`start-here-step-${step.key}`}
    >
      <Text style={[styles.number, { color: colors.text }]} accessibilityElementsHidden importantForAccessibility="no">
        {`${number}.`}
      </Text>
      <View style={styles.stepBody}>
        <Text style={[styles.stepText, { color: colors.text }]} accessibilityLabel={`Step ${number}. ${text}`}>
          {text}
        </Text>
        {step.where ? <Text style={[styles.where, { color: colors.textSecondary }]}>{shown(step.where)}</Text> : null}
        {link?.type === 'tab' ? (
          <BigButton
            label={link.label}
            variant="outline"
            compact
            onPress={() => onOpenTab(link.tab)}
            style={styles.link}
            testID={`start-here-open-${link.tab}`}
          />
        ) : null}
        {link?.type === 'emergency_manual' ? (
          <>
            <EmergencyManualEntry style={styles.manual} testID="start-here-emergency-manual" />
            <View style={styles.credits} testID="start-here-manual-credit">
              <Text style={[styles.credit, { color: colors.textSecondary }]}>{EMERGENCY_MANUAL_NOT_OURS}</Text>
              <Text style={[styles.credit, { color: colors.textSecondary }]}>{EMERGENCY_MANUAL_CREDIT}</Text>
              <Text style={[styles.credit, { color: colors.textSecondary }]}>{EMERGENCY_MANUAL_LICENCE_LINE}</Text>
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
};

export const StartHereView: React.FC<{
  content: StartHereContent;
  /** Links for admins only (the Admin tab) show to admins. */
  isAdmin: boolean;
  onOpenTab: (tab: StartHereTab) => void;
  /** The way back to where the page was opened from, named by its label ("Settings"). */
  back?: { label: string; onPress: () => void };
}> = ({ content, isAdmin, onOpenTab, back }) => {
  const colors = useThemeColors();
  return (
    <View style={styles.page} testID={`start-here-${content.kind}`}>
      {back ? (
        <TouchableOpacity
          onPress={back.onPress}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel={`Back to ${back.label}`}
          testID="start-here-back"
        >
          <Turned><ChevronLeft size={20} color={colors.text} /></Turned>
          <Text style={[styles.backText, { color: colors.text }]}>{back.label}</Text>
        </TouchableOpacity>
      ) : null}
      <View style={styles.head}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {content.title}
          </Text>
          {content.beta ? <BetaBadge label={betaBadgeLabelBeside(content.beta)} testID="start-here-beta" /> : null}
        </View>
        {content.beta ? (
          <Text
            style={[styles.beta, { color: colors.text, backgroundColor: colors.surfaceTertiary, borderColor: colors.borderDark }]}
            testID="start-here-beta-line"
          >
            {content.beta}
          </Text>
        ) : null}
        <Text style={[styles.intro, { color: colors.textSecondary }]}>{content.intro}</Text>
      </View>

      {content.steps.map((step, index) => (
        <Step key={step.key} step={step} number={index + 1} isAdmin={isAdmin} onOpenTab={onOpenTab} />
      ))}

      <View style={styles.guide}>
        <TouchableOpacity
          onPress={() => {
            Linking.openURL(content.guide.url).catch(() => undefined);
          }}
          style={styles.guideLink}
          accessibilityRole="link"
          accessibilityLabel={content.guide.label}
          testID="start-here-guide"
        >
          <ExternalLink size={18} color={colors.text} />
          <Text style={[styles.guideText, { color: colors.text }]}>{content.guide.label}</Text>
        </TouchableOpacity>
        <Text style={[styles.credit, { color: colors.textSecondary }]}>{START_HERE_GUIDE_NOTE}</Text>
      </View>
    </View>
  );
};

const line = (size: number) => Math.round(size * 1.25);

const styles = StyleSheet.create({
  page: {
    gap: spacing.md,
  },
  back: {
    minHeight: 48,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingRight: spacing.md,
    marginBottom: -spacing.sm,
  },
  backText: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
    fontWeight: typography.fontWeight.semibold,
  },
  head: {
    gap: spacing.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    flexShrink: 1,
    fontSize: typography.fontSize.lg,
    lineHeight: line(typography.fontSize.lg),
    fontWeight: typography.fontWeight.bold,
  },
  beta: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
    fontWeight: typography.fontWeight.medium,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    overflow: 'hidden',
  },
  intro: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
  },
  step: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
  },
  number: {
    minWidth: 20,
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
    fontWeight: typography.fontWeight.bold,
  },
  stepBody: {
    flex: 1,
    gap: spacing.xs,
  },
  stepText: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
    fontWeight: typography.fontWeight.semibold,
  },
  where: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
  },
  link: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
  },
  // The chart bar's button, standing alone on its own line here.
  manual: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
    marginRight: 0,
  },
  credits: {
    gap: spacing.xs,
  },
  credit: {
    fontSize: typography.fontSize.sm,
    lineHeight: line(typography.fontSize.sm),
  },
  guide: {
    gap: spacing.xs,
    paddingBottom: spacing.base,
  },
  guideLink: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  guideText: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
    fontWeight: typography.fontWeight.semibold,
    textDecorationLine: 'underline',
  },
});
