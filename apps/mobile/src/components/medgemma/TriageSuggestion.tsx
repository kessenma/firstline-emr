// apps/mobile/src/components/medgemma/TriageSuggestion.tsx
//
// MedGemma's specialty suggestion on the phone (docs/features/medgemma/triage-specialty.md, How it
// shows; the web's components/medgemma/TriageSuggestion.tsx): on a patient's card in the list
// (a suggestion, or "needs a person") and at the top of the specialty sheet (every state, as the
// web's narrow-screen drawer). What shows when is utils/medgemma/triageSuggestion.ts.
//   Suggested: up to three names from the organization's list, a short reason for the first,
//              a Use button each ("Suggested, unsure, check the form" under the model's 90);
//   Needs a person: the form is too thin (no model call), or the model was not sure;
//   nothing yet (sheet): when the next batch runs, and Suggest now on a fast connection;
//   nothing connected (sheet): the greyed line with the docs link; the admin switch hides it all.
// Use picks the name exactly as the sheet does (PatientMobileActions): the No Clinicians
// Available check, the save and, in a telehealth organization, New to In care. Never a number.
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { TRIAGE_SPECIALTY_WORDS as WORDS } from '@firstline/shared/medgemma';
import { Button } from '../ui/Button';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing } from '../../utils/theme';
import { typeStyles } from '../../theme/typography';
import { useMedGemma } from '../../hooks/useMedGemma';
import { useAvailableSpecialties } from '../../hooks/useAvailableSpecialties';
import { useTriageSuggestion } from '../../hooks/useTriageSuggestion';
import { suggestNow } from '../../services/medgemma';
import {
  batchClock,
  suggestionShows,
  suggestionsWanted,
  type SuggestionPlace,
  type SuggestionShows,
} from '../../utils/medgemma/triageSuggestion';
import { MedGemmaGreyedLine } from './MedGemmaGreyedLine';

export interface TriageSuggestionViewProps {
  shows: SuggestionShows;
  busy: boolean;
  problem: string | null;
  onUse: (name: string) => void;
  onSuggestNow: () => void;
  testID?: string;
}

/** Pure view (tested without a server). */
export const TriageSuggestionView: React.FC<TriageSuggestionViewProps> = ({ shows, busy, problem, onUse, onSuggestNow, testID }) => {
  const colors = useThemeColors();
  if (shows.kind === 'nothing') return null;
  const small = [styles.small, { color: colors.textSecondary }];
  if (shows.kind === 'greyed') {
    return (
      <View style={styles.wrap} testID={testID ?? 'medgemma-suggestion-greyed'}>
        <MedGemmaGreyedLine />
      </View>
    );
  }
  if (shows.kind === 'needsPerson') {
    return (
      <View style={styles.wrap} testID={testID ?? 'medgemma-suggestion-needs-person'}>
        <Text style={small}>{shows.why === 'too_thin' ? WORDS.needsPerson : WORDS.notSure}</Text>
      </View>
    );
  }
  if (shows.kind === 'waiting') {
    const time = shows.nextRunAt ? batchClock(shows.nextRunAt) : null;
    return (
      <View style={styles.wrap} testID={testID ?? 'medgemma-suggestion-none'}>
        <Text style={small}>{time ? WORDS.suggestsAt(time) : WORDS.waiting}</Text>
        {shows.suggestNow ? (
          <Button variant="outline" size="sm" onPress={onSuggestNow} disabled={busy} loading={busy} leftIcon={Sparkles} style={styles.start}>
            {WORDS.suggestNow}
          </Button>
        ) : null}
        {problem ? <Text style={small}>{problem}</Text> : null}
      </View>
    );
  }
  return (
    <View style={styles.wrap} testID={testID ?? (shows.unsure ? 'medgemma-suggestion-unsure' : 'medgemma-suggestion')}>
      <View style={styles.head}>
        <Sparkles size={12} color={colors.textSecondary} />
        <Text style={small}>{`${shows.unsure ? WORDS.unsure : WORDS.suggested}:`}</Text>
      </View>
      {shows.names.map((n) => (
        <View key={n.name} style={styles.row}>
          <Text style={[styles.name, { color: colors.text }]}>
            {n.name}
            {n.reason ? <Text style={{ color: colors.textSecondary }}>{` · "${n.reason}"`}</Text> : null}
            {n.noClinician ? <Text style={{ color: colors.textSecondary }}>{` · ${WORDS.noClinician}`}</Text> : null}
          </Text>
          <Button
            variant="outline"
            size="sm"
            onPress={() => onUse(n.name)}
            disabled={busy}
            accessibilityLabel={`${WORDS.use} ${n.name}`}
            testID={`medgemma-use-${n.name}`}
          >
            {WORDS.use}
          </Button>
        </View>
      ))}
    </View>
  );
};

export interface TriageSuggestionProps {
  patientId: string;
  /** The specialty can be changed now (the sheet's gate passed, the right person). */
  editable: boolean;
  hasSpecialty: boolean;
  place: SuggestionPlace;
  busy?: boolean;
  onUse: (name: string) => void;
}

export const TriageSuggestion: React.FC<TriageSuggestionProps> = ({ patientId, editable, hasSpecialty, place, busy = false, onUse }) => {
  const { info } = useMedGemma();
  const { availableSpecialties, hasSpecialty: hasClinician } = useAvailableSpecialties();
  const wanted = suggestionsWanted(info) && editable && !hasSpecialty;
  const { view, set } = useTriageSuggestion(patientId, wanted);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shows = suggestionShows({
    info,
    view,
    editable,
    hasSpecialty,
    // No list yet (still syncing): no "no clinician yet" rather than a wrong one.
    hasClinician: (name) => availableSpecialties.length === 0 || hasClinician(name),
    place,
  });
  const ask = async () => {
    setAsking(true);
    setProblem(null);
    const answer = await suggestNow(patientId);
    set(answer.view);
    if (!answer.ok) setProblem(answer.error);
    setAsking(false);
  };
  return <TriageSuggestionView shows={shows} busy={busy || asking} problem={problem} onUse={onUse} onSuggestNow={() => void ask()} />;
};

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, alignItems: 'stretch' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  name: { ...typeStyles.body, flex: 1, flexShrink: 1 },
  small: { ...typeStyles.caption },
  start: { alignSelf: 'flex-start' },
});
