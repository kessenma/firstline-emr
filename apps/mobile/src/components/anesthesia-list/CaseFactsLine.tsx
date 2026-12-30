// apps/mobile/src/components/anesthesia-list/CaseFactsLine.tsx
// The line under a running or recovering case on the phone's Theatre list and My cases: what
// the anesthesia record says of the case right now, for someone who may read that record.
//
// The words and their order come from listFactsLine (@firstline/shared/anesthesia), which the
// web's line draws too. Plain text in the style of the card's own lines: no colour, icon,
// order or mark depends on a value, and the last round is one piece with its time and its
// age. It is one text that wraps by words, in the card's scrolling body. Nothing can be
// tapped. A case without facts renders nothing, so its card is as it was.
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { listFactsLine } from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../contexts/ThemeContext';
import type { ListFactsOnPhone } from '../../hooks/useAnesthesiaListFacts';
import { BETA_LINE } from '../../utils/anesthesia/feature';
import type { ListLineEntry } from '../../utils/anesthesia/listFacts';
import { typography } from '../../utils/theme';

const SEPARATOR = ' · ';

export const CaseFactsLine: React.FC<{ line: ListLineEntry; clock?: (iso: string) => string; testID?: string }> = ({ line, clock, testID }) => {
  const colors = useThemeColors();
  const parts = listFactsLine({ entry: line.entry, readAtMs: line.readAtMs, clock });
  if (parts.length === 0) return null;
  return (
    <Text style={[styles.line, { color: colors.textSecondary }]} accessibilityRole="text" testID={testID}>
      {parts.map((part, i) => (
        <Text key={part.key} testID={testID ? `${testID}-${part.key}` : undefined}>
          {i > 0 ? SEPARATOR : ''}
          {part.text}
        </Text>
      ))}
    </Text>
  );
};

/** The line of one case, or nothing when there are no facts for it. */
export function caseFactsLine(facts: ListFactsOnPhone, caseId: string): React.ReactNode {
  const line = facts.byCase.get(caseId);
  return line ? <CaseFactsLine key="anesthesia-facts" line={line} clock={facts.clock} testID={`anesthesia-facts-${caseId}`} /> : null;
}

/** Above the cards, while any of them shows the line: the anesthesia record's Beta sentence. */
export const CaseFactsNote: React.FC<{ facts: ListFactsOnPhone; shown: readonly { id: string }[] }> = ({ facts, shown }) => {
  const colors = useThemeColors();
  if (!shown.some((c) => facts.byCase.has(c.id))) return null;
  return (
    <Text style={[styles.line, { color: colors.textSecondary }]} accessibilityRole="text" testID="anesthesia-facts-note">
      {BETA_LINE}
    </Text>
  );
};

const styles = StyleSheet.create({
  line: { fontSize: typography.fontSize.base, lineHeight: Math.round(typography.fontSize.base * 1.25) },
});
