// apps/mobile/src/components/patient-chart/anesthesia/EmergencyManualEntry.tsx
// The way in to the Stanford Emergency Manual (plan D19): a plain button that says
// "Emergency manual". It sits on the patient chart, as the first row of what scrolls in the
// Info tab (patient-info/PatientInfoView; in the chart's dashboard view that is the Patient
// info sheet), and in Start here in Settings. It is fixed nowhere: not at the top of the
// record's own screens (Kyle, board Q38, 21 Dec 2026) and not on the chart's "Anesthesia
// record" bar, which stays in place between the chart's header and its tabs (board Q42, 22 Dec
// 2026: "Move it into the chart's Info tab, so it scrolls away with the page"). On an open case
// it is the first row of what scrolls in the Now, Watcher, After and Summary tabs (`row`; round
// 2, D15; board Q64: "if it is at the top of a case that is fine, but I don't want it to be
// sticky"): seen on a large and a small iPhone, it goes up with the tab's page, under the case's
// header and tabs, which stay. It is part of the Beta feature: with the organization's switch
// off it draws nothing.
//
// The manual opens over the screen (EmergencyManualViewer, a window of its own). The screen
// underneath stays as it was. The page last read is remembered here for as long as this
// screen stays open (an open case keeps it itself, for all its tabs and forms:
// EmergencyManualPage), so going back to the manual in the same emergency lands where the
// reader was.
//
// Opening it charts nothing, and nothing in the record opens it: no reading, alarm or entry
// leads here. A person taps the button.
import React, { useContext, useRef, useState } from 'react';
import {
  Keyboard,
  StyleSheet,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BookOpen } from 'lucide-react-native';
import { useAnesthesiaFeature } from '../../../hooks/useAnesthesiaFeature';
import { EMERGENCY_MANUAL_LABEL } from '../../../utils/anesthesia/emergencyManual';
import { said } from '../../../utils/anesthesia/reader';
import { CHROME_MAX_FONT_SCALE } from '../../../utils/textScale';
import { spacing } from '../../../utils/theme';
import { Button } from '../../ui/Button';

/** The viewer and the PDF library it uses are loaded on the first opening, not before. */
function viewer() {
  return (require('./EmergencyManualViewer') as typeof import('./EmergencyManualViewer')).EmergencyManualViewer;
}

/**
 * The page last read, kept by a screen that draws the button in views that come and go. The
 * open case is such a screen: each tab has its own view, and a form takes the view's place
 * while it is open (seen on a simulator: without this, the manual started at its first page
 * again after a note form was opened and closed). A button outside such a screen keeps the
 * page itself, as before.
 */
export const EmergencyManualPage = React.createContext<React.MutableRefObject<number | null> | null>(null);

export const EmergencyManualEntry: React.FC<{
  style?: StyleProp<ViewStyle>;
  /** The same button without margins of its own, for a list that sets the gaps between its rows. */
  row?: boolean;
  testID?: string;
}> = ({ style, row = false, testID = 'anesthesia-emergency-manual' }) => {
  const { enabled } = useAnesthesiaFeature();
  const [open, setOpen] = useState(false);
  const ownPage = useRef<number | null>(null);
  const lastPage = useContext(EmergencyManualPage) ?? ownPage;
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
      <Button
        variant="outline"
        leftIcon={BookOpen}
        onPress={openManual}
        style={[row ? styles.row : styles.button, style]}
        accessibilityLabel={said(EMERGENCY_MANUAL_LABEL)}
        maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
        testID={testID}
      >
        {said(EMERGENCY_MANUAL_LABEL)}
      </Button>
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
  // The shared outline Button, held at 48 pt like "Hand over" (BigButton compact) on the case.
  button: {
    minHeight: 48,
    marginVertical: 3,
    marginRight: spacing.sm,
  },
  row: {
    minHeight: 48,
  },
});
