// The mic button on a note form text field, and the provider that gives every button on the
// form one shared controller (useFieldMic: one field listens at a time). Without the provider,
// with voice dictation switched off (FeatureFlags.VOICE_DICTATION) or where speech recognition
// can't run, the button draws nothing.
//
// Looks like the mic in the message composer (messages/MessageInput.tsx): a round button with a
// mic, red with a stop square while it listens. The mic takes `primaryText` (the brand colour
// with a contrast floor): `primary` in a teal brand's dark theme was 3.2:1 on the button.

import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { Alert, StyleSheet, TouchableOpacity } from 'react-native';
import { Mic, Square } from 'lucide-react-native';
import { t } from '@firstline/shared/i18n';
import { FeatureFlags } from '../../../../config/featureFlags';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius } from '../../../../utils/theme';
import { useFieldMic, type FieldMicController } from './useFieldMic';

const FieldMicContext = createContext<FieldMicController | null>(null);

const ActiveFieldMicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const controller = useFieldMic();
  const { error } = controller;
  useEffect(() => {
    if (error) Alert.alert(t("Couldn't start dictation"), error);
  }, [error]);
  return <FieldMicContext.Provider value={controller}>{children}</FieldMicContext.Provider>;
};

/** Wrap a form with it to give its fields a mic. */
export const FieldMicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!FeatureFlags.VOICE_DICTATION) return <>{children}</>;
  return <ActiveFieldMicProvider>{children}</ActiveFieldMicProvider>;
};

interface FieldMicButtonProps<K extends string> {
  /** The field's key in the note (also what the form's onChange takes). */
  field: K;
  /** The field's label, for the screen reader. */
  label: string;
  value: string | undefined;
  onChange: (name: K, value: string) => void;
}

/**
 * Sits at the top right of a field's wrapper, level with its label (24 pt, 44 pt to touch).
 * The wrapper must be the field's own View (the button is placed absolutely inside it).
 */
export function FieldMicButton<K extends string>({ field, label, value, onChange }: FieldMicButtonProps<K>) {
  const controller = useContext(FieldMicContext);
  const colors = useThemeColors();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const text = value ?? '';

  const fieldChanged = controller?.fieldChanged;
  const release = controller?.release;
  useEffect(() => {
    fieldChanged?.(field, text);
  }, [fieldChanged, field, text]);
  useEffect(() => () => release?.(field), [release, field]);

  const write = useCallback((next: string) => onChangeRef.current(field, next), [field]);
  const toggle = controller?.toggle;
  const onPress = useCallback(() => {
    void toggle?.(field, text, write);
  }, [toggle, field, text, write]);

  if (!controller || !controller.ready) return null;
  const listening = controller.activeField === field;

  return (
    <TouchableOpacity
      testID={`field-mic-${field}`}
      accessibilityRole="button"
      accessibilityLabel={
        listening
          ? t('Stop dictating into {field}', { field: label })
          : t('Dictate into {field}', { field: label })
      }
      accessibilityState={{ selected: listening }}
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      style={[
        styles.button,
        listening
          ? { backgroundColor: colors.error }
          : { backgroundColor: colors.backgroundSecondary, borderColor: colors.border },
      ]}
    >
      {listening ? (
        <Square size={10} color={colors.textInverse} fill={colors.textInverse} />
      ) : (
        <Mic size={14} color={colors.primaryText} />
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    top: -3,
    right: 0,
    width: 24,
    height: 24,
    borderRadius: borderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
