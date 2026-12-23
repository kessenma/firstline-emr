// apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualEntry.tsx
// The way in to the Stanford Emergency Manual (plan D19): a plain button that says
// "Emergency manual". It sits on the patient chart, as the first row of what scrolls in the
// Info tab (patient-info/PatientInfoView; in the chart's dashboard view that is the Patient
// info sheet), and in Start here in Settings. It is fixed nowhere: not at the top of the
// record's own screens (Kyle, board Q38, 21 Dec 2026) and not on the chart's "Anesthesia
// record" bar, which stays in place between the chart's header and its tabs (board Q42, 22 Dec
// 2026: "Move it into the chart's Info tab, so it scrolls away with the page"). It is part of
// the Beta feature: with the organization's switch off it draws nothing.
//
// The manual opens over the screen (EmergencyManualViewer, a window of its own). The screen
// underneath stays as it was. The page last read is remembered here for as long as this
// screen stays open, so going back to the manual in the same emergency lands where the
// reader was.
//
// Opening it charts nothing, and nothing in the record opens it: no reading, alarm or entry
// leads here. A person taps the button.
import React, { useRef, useState } from 'react';
import {
  Keyboard,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BookOpen } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { useAnesthesiaFeature } from '../../../hooks/useAnesthesiaFeature';
import { EMERGENCY_MANUAL_LABEL } from '../../../utils/anesthesia/emergencyManual';
import { said } from '../../../utils/anesthesia/reader';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';
import { spacing, typography } from '../../../utils/theme';

/** The viewer and the PDF library it uses are loaded on the first opening, not before. */
function viewer() {
  return (require('./EmergencyManualViewer') as typeof import('./EmergencyManualViewer')).EmergencyManualViewer;
}

export const EmergencyManualEntry: React.FC<{
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ style, testID = 'anesthesia-emergency-manual' }) => {
  const colors = useThemeColors();
  const { enabled } = useAnesthesiaFeature();
  const [open, setOpen] = useState(false);
  const lastPage = useRef<number | null>(null);
  // Android, Display size changed in Settings while the manual is open: the app follows the
  // change in place, but a window that is already open keeps its old measure (seen on an
  // emulator: the pages and the Contents button ran off the right edge until the manual
  // was closed). So the manual's window is made again for the new size, on the page the
  // reader was on. The number does not change on an iPhone.
  const { scale: displayScale } = useWindowDimensions();
  if (!enabled) return null;

  const openManual = () => {
    // The system keyboard would stay up over the manual; what was typed stays in its field.
    Keyboard.dismiss();
    setOpen(true);
  };
  const Viewer = open ? viewer() : null;

  return (
    <>
      <TouchableOpacity
        onPress={openManual}
        style={[styles.button, { backgroundColor: colors.background, borderColor: colors.borderStrong }, style]}
        accessibilityRole="button"
        accessibilityLabel={said(EMERGENCY_MANUAL_LABEL)}
        testID={testID}
      >
        <BookOpen size={18} color={colors.text} />
        <Text style={[styles.label, { color: colors.text }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
          {said(EMERGENCY_MANUAL_LABEL)}
        </Text>
      </TouchableOpacity>
      {Viewer ? (
        <Viewer
          key={displayScale}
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
  // An outlined button like "Hand over" on the case, 48 pt high.
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    marginVertical: 3,
    marginRight: spacing.sm,
    borderWidth: 1,
    borderRadius: 8,
  },
  label: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
});
