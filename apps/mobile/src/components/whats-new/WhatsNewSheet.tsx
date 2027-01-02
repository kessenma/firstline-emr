// src/components/whats-new/WhatsNewSheet.tsx
//
// The launch sheet (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W4, W5): the
// same list as Profile → What's new, without "New" tags (every line is new here), and a Done
// button. Keep it mounted and toggle `visible` (components/BottomSheet.tsx).

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BottomSheet } from '../BottomSheet';
import { Button } from '../ui/Button';
import { WhatsNewList } from './WhatsNewList';
import type { PhoneWhatsNew } from '../../whatsNew/rules';
import { spacing } from '../../utils/theme';

export interface WhatsNewSheetProps {
  visible: boolean;
  onClose: () => void;
  view: PhoneWhatsNew;
  webUrl: string | null;
  docsUrl: string;
}

export function WhatsNewSheet({ visible, onClose, view, webUrl, docsUrl }: WhatsNewSheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title="What's new" snapPoint={75} hideTabBarWhileOpen>
      <View style={styles.body} testID="whats-new-sheet">
        <WhatsNewList view={view} webUrl={webUrl} docsUrl={docsUrl} />
        <Button onPress={onClose} testID="whats-new-done">
          Done
        </Button>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.lg,
    paddingBottom: spacing.xl,
  },
});
