// apps/mobile/src/components/start-here/StartHereSheet.tsx
// "Start here" as a sheet (specialties plan D19): the one way it is shown on the phone. Settings
// opens it from its row; a later phase (B6) can open the same sheet after entering the demo.
//
// It decides by itself whether there is anything to show (useStartHere): for an account with no
// "Start here", or with the organization's anesthesia switch off, it never presents, and a sheet
// left open when the switch goes off closes. It stays mounted while hidden, as the app's
// BottomSheet needs.
//
// A step's link to a tab closes the sheet, tells whoever opened it (`onLeave`, so Settings closes
// too) and then switches tab. The sheet is drawn outside the navigator, so it goes through the
// app's navigation ref.
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { navigateFromService } from '../../services/PushNotificationService';
import { spacing } from '../../utils/theme';
import { BottomSheet } from '../BottomSheet';
import { START_HERE_LABEL, type StartHereTab } from './startHereContent';
import { StartHereView } from './StartHereView';
import { useStartHere } from './useStartHere';

export const StartHereSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  /** Called when a step takes the reader to another part of the app. */
  onLeave?: () => void;
}> = ({ visible, onClose, onLeave }) => {
  const { content, isAdmin } = useStartHere();

  // Asked to show with nothing to show (the switch went off while it was open): close.
  const nothingToShow = visible && content === null;
  useEffect(() => {
    if (nothingToShow) onClose();
  }, [nothingToShow, onClose]);

  const openTab = (tab: StartHereTab) => {
    onClose();
    onLeave?.();
    navigateFromService(tab);
  };

  return (
    <BottomSheet
      visible={visible && content !== null}
      onClose={onClose}
      title={START_HERE_LABEL}
      snapPoint={85}
      showHandle={true}
      showCloseButton={true}
    >
      {content ? (
        <View style={styles.content}>
          <StartHereView content={content} isAdmin={isAdmin} onOpenTab={openTab} />
        </View>
      ) : null}
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingBottom: spacing.lg,
  },
});
