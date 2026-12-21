// apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualEntry.tsx
// The one way in to the Stanford Emergency Manual (plan D19): a plain button that says
// "Emergency manual". It sits at the top of every screen of the anesthesia record, beside the
// Beta line, so it is one tap away on every tab of a case and from inside an open form, and on
// the patient chart beside "Start a case". It is part of the Beta feature: with the
// organization's switch off it draws nothing.
//
// The manual opens over the screen (EmergencyManualViewer, a window of its own). The screen
// underneath stays as it was: an open form keeps what was typed in it. The page last read is
// remembered here for as long as this screen stays open, so going back to the manual in the
// same emergency lands where the reader was.
//
// Opening it charts nothing, and nothing in the record opens it: no reading, alarm or entry
// leads here. A person taps the button.
import React, { useRef, useState } from 'react';
import { Keyboard, StyleSheet, Text, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import { BookOpen } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { useAnesthesiaFeature } from '../../../hooks/useAnesthesiaFeature';
import { EMERGENCY_MANUAL_LABEL } from '../../../utils/anesthesia/emergencyManual';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';
import { spacing, typography } from '../../../utils/theme';
import { BigButton } from './parts';

/** The viewer and the PDF library it uses are loaded on the first opening, not before. */
function viewer() {
  return (require('./EmergencyManualViewer') as typeof import('./EmergencyManualViewer')).EmergencyManualViewer;
}

export const EmergencyManualEntry: React.FC<{
  /** `top`: the slim button beside the Beta line. `chart`: a button like "Start a case". */
  variant: 'top' | 'chart';
  style?: StyleProp<ViewStyle>;
}> = ({ variant, style }) => {
  const colors = useThemeColors();
  const { enabled } = useAnesthesiaFeature();
  const [open, setOpen] = useState(false);
  const lastPage = useRef<number | null>(null);
  if (!enabled) return null;

  const openManual = () => {
    // The system keyboard would stay up over the manual; what was typed stays in its field.
    Keyboard.dismiss();
    setOpen(true);
  };
  const Viewer = open ? viewer() : null;

  return (
    <>
      {variant === 'top' ? (
        <TouchableOpacity
          onPress={openManual}
          style={[styles.top, { backgroundColor: colors.background, borderColor: colors.borderDark }, style]}
          accessibilityRole="button"
          accessibilityLabel={EMERGENCY_MANUAL_LABEL}
          testID="anesthesia-emergency-manual"
        >
          <BookOpen size={18} color={colors.text} />
          <Text style={[styles.topText, { color: colors.text }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
            {EMERGENCY_MANUAL_LABEL}
          </Text>
        </TouchableOpacity>
      ) : (
        <BigButton
          label={EMERGENCY_MANUAL_LABEL}
          variant="outline"
          compact
          onPress={openManual}
          style={style}
          testID="anesthesia-chart-emergency-manual"
        />
      )}
      {Viewer ? (
        <Viewer
          startPage={lastPage.current}
          onPage={(page) => {
            lastPage.current = page;
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  top: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderLeftWidth: 1,
    borderBottomWidth: 1,
  },
  topText: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
});
