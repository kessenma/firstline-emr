// apps/mobile/src/components/anesthesia-list/RequestLine.tsx
// One request for anesthesia as lines of plain words, for the Theatre list's queue and the
// chart's sheet. The phone's twin of the web's apps/web/components/anesthesia-list/
// RequestLine.tsx: the same words from @firstline/shared/anesthesia (requestViews.ts), in the
// same order. A lead's label after a name comes from the labels file through LeadLabel.
//
// Nothing here is coloured, sorted or marked by urgency or by age: "now" and "not taken" are
// said in words. What was typed under Other is drawn as text. Every line wraps by words, also
// at the largest text size on a small phone; nothing here can be tapped.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { RequestLineWords } from '@firstline/shared/anesthesia';
import { spacing } from '../../utils/theme';
import { LEAD_NAME_ROW, LeadLabel } from '../ui/LeadLabel';
import { Text } from '../ui/Text';

/** "Asked by … · 4 min ago", then who holds it or that nobody took it, then a planned case. */
export const RequestPeopleLines: React.FC<{ words: RequestLineWords; testID?: string }> = ({ words, testID }) => (
  <>
    <View style={LEAD_NAME_ROW} testID={testID ? `${testID}-asked` : undefined}>
      <Text role="body" color="secondary" style={styles.piece}>
        {words.askedBy}
      </Text>
      <LeadLabel label={words.askedByLead} />
      {words.asked ? (
        <Text role="body" color="secondary" style={styles.piece}>
          {`· ${words.asked}`}
        </Text>
      ) : null}
    </View>
    {words.takenBy ? (
      <View style={LEAD_NAME_ROW} testID={testID ? `${testID}-taken` : undefined}>
        <Text role="body" style={styles.piece}>
          {words.takenBy}
        </Text>
        <LeadLabel label={words.takenByLead} />
        {words.taken ? (
          <Text role="body" color="secondary" style={styles.piece}>
            {`· ${words.taken}`}
          </Text>
        ) : null}
      </View>
    ) : null}
    {words.notTaken ? (
      <Text role="body" testID={testID ? `${testID}-not-taken` : undefined}>
        {words.notTaken}
      </Text>
    ) : null}
    {words.casePlanned ? (
      <Text role="body" color="secondary" testID={testID ? `${testID}-case-planned` : undefined}>
        {words.casePlanned}
      </Text>
    ) : null}
  </>
);

/** "Z.M. #10023 · Nerve block · Now": all a queue line says of the patient and the request. */
export const RequestHeadLine: React.FC<{ words: RequestLineWords; testID?: string }> = ({ words, testID }) => (
  <View style={styles.head} testID={testID}>
    {words.initials ? (
      <Text role="value" style={styles.piece}>
        {words.initials}
      </Text>
    ) : null}
    {words.recordNumber ? (
      <Text role="code" color="secondary" style={styles.piece}>
        {words.recordNumber}
      </Text>
    ) : null}
    <Text role="reading" style={styles.piece}>
      {words.reason}
    </Text>
    <Text role="reading" color="secondary" style={styles.piece}>
      {words.when}
    </Text>
  </View>
);

/** The reason and now or later, as the chart's sheet heads an open request. */
export const RequestReasonLine: React.FC<{ words: RequestLineWords; testID?: string }> = ({ words, testID }) => (
  <View style={styles.head} testID={testID}>
    <Text role="value" style={styles.piece}>
      {words.reason}
    </Text>
    <Text role="reading" color="secondary" style={styles.piece}>
      {words.when}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm, rowGap: 2 },
  // Never wider than its row: a long piece wraps between its words instead of running off.
  piece: { maxWidth: '100%', flexShrink: 1 },
});
