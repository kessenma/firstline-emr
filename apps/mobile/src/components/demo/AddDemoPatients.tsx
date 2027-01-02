// apps/mobile/src/components/demo/AddDemoPatients.tsx
//
// The demo's "Add demo patients" on the patient dashboard (Kyle's DP1-DP5; the web's
// components/demo/AddDemoPatients.tsx, in the same shared words): only for a demo visitor's own
// session (the profile's `demo.setup` key is there only then), surgical and telehealth alike. A
// language choice (Arabic, English, Mix; the server remembers the last one per visitor), the
// button, and one line: what the button does and how many are left, "Adding 5 patients…", then
// the server's line (MedGemma is reading them), or that the pool is used up. After an add it
// reads the list and MedGemma's marks again at once and every 15 s for four minutes (`onAdded`).
// Route and rules: services/demoPatients.ts.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { UserPlus } from 'lucide-react-native';
import {
  ADD_DEMO_PATIENTS_TEXT as T,
  canAddDemoPatients,
  DEMO_PATIENTS_CHOICES,
  demoPatientsLine,
  stateAfterAnswer,
  type AddDemoPatientsPhase,
  type DemoPatientsState,
} from '@firstline/shared/demo';
import { Button } from '../ui/Button';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useOrgProfile } from '../../hooks/useOrgProfile';
import { spacing, borderRadius } from '../../utils/theme';
import { typeStyles } from '../../theme/typography';
import {
  DEMO_PATIENTS_FOLLOW_FOR_MS,
  DEMO_PATIENTS_FOLLOW_MS,
  addDemoPatients,
  readDemoPatients,
  type AddDemoPatientsResult,
} from '../../services/demoPatients';

/** The strip's state and its actions, kept by whoever owns the dashboard (see `useAddDemoPatients`). */
export interface DemoPatientsControl {
  /** A visitor's own session: the strip is drawn. */
  shown: boolean;
  state: DemoPatientsState | null;
  language: string | null;
  phase: AddDemoPatientsPhase;
  pick: (language: string) => void;
  press: () => Promise<void>;
}

export interface UseAddDemoPatientsOptions {
  /** Read the list and MedGemma's answers again (at once after an add, then every 15 s). */
  onAdded?: () => void;
  /** For tests: what reads and adds. */
  read?: () => Promise<DemoPatientsState | null>;
  add?: (language: string | null) => Promise<AddDemoPatientsResult>;
}

/**
 * The read, the add and the follow-up reads, as a hook of their own. The phone dashboard holds it
 * itself: the strip moves from above the empty state into the card list once patients arrive,
 * and a strip that kept this inside would be drawn anew there, losing the server's line and
 * stopping the 15 s reads that bring MedGemma's answers.
 */
export function useAddDemoPatients({ onAdded, read = readDemoPatients, add = addDemoPatients }: UseAddDemoPatientsOptions = {}): DemoPatientsControl {
  const { demo } = useOrgProfile();
  const shown = !!demo && demo.setup !== undefined;
  // The visitor's answer (surgical or telehealth) changes the pool: read it again then.
  const setup = shown ? (demo?.setup ?? null) : undefined;
  const [state, setState] = useState<DemoPatientsState | null>(null);
  const [language, setLanguage] = useState<string | null>(null);
  const [phase, setPhase] = useState<AddDemoPatientsPhase>({ kind: 'idle' });
  const follow = useRef<ReturnType<typeof setInterval> | null>(null);
  const busy = useRef(false);
  // Counts adds, so a read that started before one doesn't overwrite its newer numbers.
  const adds = useRef(0);
  const refs = useRef({ onAdded, read, add, language, state });
  refs.current = { onAdded, read, add, language, state };

  useEffect(
    () => () => {
      if (follow.current) clearInterval(follow.current);
    },
    [],
  );

  useEffect(() => {
    if (setup === undefined) return;
    let live = true;
    const at = adds.current;
    void refs.current
      .read()
      .catch(() => null)
      .then((r) => {
        if (!live || !r || adds.current !== at) return;
        setState(r);
        setLanguage((l) => l ?? r.language);
      });
    return () => {
      live = false;
    };
  }, [setup]);

  const press = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    adds.current += 1;
    setPhase({ kind: 'adding' });
    const result = await refs.current.add(refs.current.language ?? refs.current.state?.language ?? null);
    busy.current = false;
    if (!result.ok) {
      setState((before) => stateAfterAnswer(before, result.status, result.body));
      setPhase({ kind: 'error', text: result.text });
      return;
    }
    setState((before) => stateAfterAnswer(before, 200, result.answer));
    setLanguage(result.answer.language);
    setPhase({ kind: 'done', text: result.text });
    refs.current.onAdded?.();
    const started = Date.now();
    if (follow.current) clearInterval(follow.current);
    follow.current = setInterval(() => {
      refs.current.onAdded?.();
      if (Date.now() - started > DEMO_PATIENTS_FOLLOW_FOR_MS && follow.current) {
        clearInterval(follow.current);
        follow.current = null;
      }
    }, DEMO_PATIENTS_FOLLOW_MS);
  }, []);

  return { shown, state, language, phase, pick: setLanguage, press };
}

export interface AddDemoPatientsProps extends UseAddDemoPatientsOptions {
  /** State held by the screen (`useAddDemoPatients`), so it outlives a move of the strip. */
  control?: DemoPatientsControl;
  style?: StyleProp<ViewStyle>;
}

export const AddDemoPatients: React.FC<AddDemoPatientsProps> = ({ control, style, ...options }) => {
  const colors = useThemeColors();
  const own = useAddDemoPatients(options);
  const { shown, state, language, phase, pick, press } = control ?? own;
  if (!shown) return null;

  const adding = phase.kind === 'adding';
  const picked = language ?? state?.language ?? null;
  return (
    <View style={[styles.strip, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }, style]} testID="demo-add-patients">
      <View style={styles.lineRow}>
        <UserPlus size={16} color={colors.textSecondary} />
        <Text style={[styles.line, { color: colors.textSecondary }]} accessibilityLiveRegion="polite" testID="demo-add-patients-line">
          {demoPatientsLine(phase, state)}
        </Text>
      </View>
      <View style={styles.controls}>
        <View accessibilityRole="radiogroup" accessibilityLabel={T.languageLabel} style={[styles.segments, { borderColor: colors.border }]}>
          {DEMO_PATIENTS_CHOICES.map((c) => {
            const checked = picked === c.key;
            return (
              <Pressable
                key={c.key}
                onPress={() => pick(c.key)}
                disabled={adding}
                accessibilityRole="radio"
                accessibilityState={{ checked, disabled: adding }}
                accessibilityLabel={c.label}
                style={[styles.segment, checked && { backgroundColor: colors.primary }]}
                testID={`demo-add-patients-${c.key}`}
              >
                <Text style={[styles.segmentText, { color: checked ? colors.primaryForeground : colors.text }]}>{c.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Button
          variant="outline"
          size="sm"
          onPress={() => void press()}
          disabled={!canAddDemoPatients(phase, state)}
          loading={adding}
          testID="demo-add-patients-send"
        >
          {T.button}
        </Button>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  strip: {
    marginHorizontal: spacing.base,
    marginTop: spacing.sm,
    padding: spacing.sm,
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
  },
  lineRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  line: { ...typeStyles.caption, flex: 1 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  segments: { flexDirection: 'row', borderWidth: 1, borderRadius: borderRadius.md, padding: 2, gap: 2 },
  segment: { minHeight: 36, minWidth: 44, paddingHorizontal: spacing.sm, borderRadius: borderRadius.sm, justifyContent: 'center', alignItems: 'center' },
  segmentText: { ...typeStyles.caption },
});
