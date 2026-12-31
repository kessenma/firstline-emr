// apps/mobile/src/components/demo/SampleIntakeStrip.tsx
//
// The demo's "Send sample Arabic intake" on the patient dashboard (Gxza Health demo, ORG24; the
// web's components/demo/SampleIntakeStrip.tsx): only for a demo visitor's own session (the
// profile's `demo.setup` key is there only then), with the line saying the patients are made up.
// After a send it refreshes the list at once and the list and MedGemma's marks every 15 s for four
// minutes (`onSent`), so the suggestions and "Look first" show as they come. Route and rules:
// services/demoSampleIntake.ts.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Languages } from 'lucide-react-native';
import { SAMPLE_INTAKE_TEXT as T } from '@firstline/shared/demo';
import { Button } from '../ui/Button';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useOrgProfile } from '../../hooks/useOrgProfile';
import { spacing, borderRadius } from '../../utils/theme';
import { typeStyles } from '../../theme/typography';
import { SAMPLE_FOLLOW_FOR_MS, SAMPLE_FOLLOW_MS, sendSampleIntake, type SampleIntakeResult } from '../../services/demoSampleIntake';

type State = { kind: 'idle' | 'sending' } | { kind: 'done' | 'error'; text: string };

/** The strip's state and its send, kept by whoever owns the dashboard (see `useSampleIntake`). */
export interface SampleIntake {
  state: State;
  press: () => Promise<void>;
}

/**
 * The send and the follow-up reads, as a hook of their own. The phone dashboard holds it itself:
 * the strip moves from above the empty state into the card list once the five patients arrive,
 * and a strip that kept this inside would be drawn anew there, losing the server's line and
 * stopping the 15 s reads that bring MedGemma's answers.
 */
export function useSampleIntake({ onSent, send = sendSampleIntake }: { onSent?: () => void; send?: () => Promise<SampleIntakeResult> } = {}): SampleIntake {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const follow = useRef<ReturnType<typeof setInterval> | null>(null);
  const sending = useRef(false);
  const onSentRef = useRef(onSent);
  onSentRef.current = onSent;
  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(
    () => () => {
      if (follow.current) clearInterval(follow.current);
    },
    [],
  );

  const press = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    setState({ kind: 'sending' });
    const result = await sendRef.current();
    sending.current = false;
    if (!result.ok) {
      setState({ kind: 'error', text: result.text });
      return;
    }
    setState({ kind: 'done', text: result.text });
    onSentRef.current?.();
    const started = Date.now();
    if (follow.current) clearInterval(follow.current);
    follow.current = setInterval(() => {
      onSentRef.current?.();
      if (Date.now() - started > SAMPLE_FOLLOW_FOR_MS && follow.current) {
        clearInterval(follow.current);
        follow.current = null;
      }
    }, SAMPLE_FOLLOW_MS);
  }, []);

  return { state, press };
}

export interface SampleIntakeStripProps {
  /** Read the list and MedGemma's answers again (at once after a send, then every 15 s). */
  onSent?: () => void;
  /** For tests: what sends it. */
  send?: () => Promise<SampleIntakeResult>;
  /** State held by the screen (`useSampleIntake`), so it outlives a move of the strip. */
  intake?: SampleIntake;
  style?: StyleProp<ViewStyle>;
}

export const SampleIntakeStrip: React.FC<SampleIntakeStripProps> = ({ onSent, send, intake, style }) => {
  const colors = useThemeColors();
  const { demo } = useOrgProfile();
  const own = useSampleIntake({ onSent, send });
  const { state, press } = intake ?? own;

  // A visitor's own session only: `setup` is sent (null or an answer) for them alone.
  if (!demo || demo.setup === undefined) return null;

  const line = state.kind === 'done' || state.kind === 'error' ? state.text : T.note;
  return (
    <View style={[styles.strip, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }, style]} testID="demo-sample-intake">
      <View style={styles.lineRow}>
        <Languages size={16} color={colors.textSecondary} />
        <Text style={[styles.line, { color: colors.textSecondary }]} accessibilityLiveRegion="polite" testID="demo-sample-intake-line">
          {line}
        </Text>
      </View>
      <Button
        variant="outline"
        size="sm"
        onPress={() => void press()}
        disabled={state.kind === 'sending'}
        loading={state.kind === 'sending'}
        style={styles.button}
        testID="demo-sample-intake-send"
      >
        {state.kind === 'sending' ? T.sending : T.button}
      </Button>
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
  button: { alignSelf: 'flex-start' },
});
