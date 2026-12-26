// apps/mobile/src/components/SignOutSheet.tsx
//
// The sign-out question as a bottom sheet (wording and order: utils/signOutData.ts), with a
// small storage picture: how much this app's data takes on the phone next to the phone's
// free and total space (utils/appStorage.ts, measured in services/appStorage.ts when the
// sheet opens). The answer goes back through useSignOutSheet().choose, which
// LocalDataGuard.askSignOut awaits.

import React, { useCallback, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Button } from './ui/Button';
import { useThemeColors } from '../contexts/ThemeContext';
import type { SignOutChoice, SignOutQuestion } from '../utils/signOutData';
import {
  storageAccessibilityLabel,
  storageLines,
  storageShares,
  type PhoneStorage,
} from '../utils/appStorage';
import { measurePhoneStorage } from '../services/appStorage';
import type { ButtonVariant } from '../utils/buttonColors';

type StorageState = PhoneStorage | null | 'loading';

const lh = (size: number) => Math.round(size * 1.25);

/** Suggested answer first and filled; the other answer outlined; Cancel last. */
export function sheetButtons(question: SignOutQuestion) {
  const answers = question.buttons.filter(b => b.value !== 'cancel');
  const ordered = [...answers.filter(b => b.preferred), ...answers.filter(b => !b.preferred)];
  const cancel = question.buttons.filter(b => b.value === 'cancel');
  return [...ordered, ...cancel].map(b => {
    const variant: ButtonVariant =
      b.value === 'cancel'
        ? 'ghost'
        : b.preferred
          ? b.style === 'destructive'
            ? 'destructive'
            : 'default'
          : 'outline';
    return { text: b.text, value: b.value, variant };
  });
}

export function StorageBar({ storage }: { storage: PhoneStorage }) {
  const colors = useThemeColors();
  const shares = storageShares(storage);
  const lines = storageLines(storage);
  return (
    <View
      testID="sign-out-storage"
      accessible
      accessibilityLabel={storageAccessibilityLabel(storage)}
      style={styles.storage}
    >
      <Text style={[styles.storageTitle, { color: colors.textSecondary }]}>Storage on this phone</Text>
      <View style={[styles.bar, { backgroundColor: colors.surfaceTertiary }]}>
        <View testID="storage-bar-app" style={{ flex: shares.app, backgroundColor: colors.primary }} />
        <View testID="storage-bar-other" style={{ flex: shares.other, backgroundColor: colors.borderStrong }} />
        <View style={{ flex: shares.free }} />
      </View>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: colors.primary }]} />
          <Text style={[styles.legendText, { color: colors.text }]}>{lines.app}</Text>
        </View>
        <Text style={[styles.legendText, { color: colors.textSecondary }]}>{lines.phone}</Text>
      </View>
      <Text style={[styles.detail, { color: colors.textSecondary }]}>{lines.detail}</Text>
    </View>
  );
}

interface SignOutSheetProps {
  question: SignOutQuestion | null;
  storage: StorageState;
  onChoose: (choice: SignOutChoice) => void;
}

export function SignOutSheet({ question, storage, onChoose }: SignOutSheetProps) {
  const colors = useThemeColors();
  return (
    <Modal
      visible={question !== null}
      transparent
      animationType="slide"
      onRequestClose={() => onChoose('cancel')}
    >
      <SafeAreaProvider>
        <Pressable
          style={styles.backdrop}
          accessibilityLabel="Cancel sign out"
          onPress={() => onChoose('cancel')}
        />
        <SafeAreaView
          edges={['bottom']}
          style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          {question && (
            <View testID="sign-out-sheet">
              <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
                {question.title}
              </Text>
              <Text style={[styles.message, { color: colors.textSecondary }]}>{question.message}</Text>
              {storage === 'loading' ? (
                <Text style={[styles.detail, styles.storage, { color: colors.textSecondary }]}>
                  Measuring storage…
                </Text>
              ) : storage ? (
                <StorageBar storage={storage} />
              ) : null}
              <View style={styles.buttons}>
                {sheetButtons(question).map(b => (
                  <Button
                    key={b.value}
                    variant={b.variant}
                    onPress={() => onChoose(b.value)}
                    testID={`sign-out-${b.value}`}
                  >
                    {b.text}
                  </Button>
                ))}
              </View>
            </View>
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

/**
 * State for the sheet: render `sheet` once (e.g. at the end of the profile screen) and pass
 * `choose` to askSignOut. Storage is measured each time the sheet opens.
 */
export function useSignOutSheet() {
  const [question, setQuestion] = useState<SignOutQuestion | null>(null);
  const [storage, setStorage] = useState<StorageState>('loading');
  const resolveRef = useRef<((choice: SignOutChoice) => void) | null>(null);

  const choose = useCallback((q: SignOutQuestion) => {
    resolveRef.current?.('cancel');
    setStorage('loading');
    setQuestion(q);
    measurePhoneStorage()
      .then(s => setStorage(s))
      .catch(() => setStorage(null));
    return new Promise<SignOutChoice>(resolve => {
      resolveRef.current = resolve;
    });
  }, []);

  const onChoose = useCallback((choice: SignOutChoice) => {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    setQuestion(null);
    resolve?.(choice);
  }, []);

  return {
    choose,
    sheet: <SignOutSheet question={question} storage={storage} onChoose={onChoose} />,
  };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  title: { fontSize: 18, lineHeight: lh(18), fontWeight: '600' },
  message: { fontSize: 15, lineHeight: lh(15), marginTop: 6 },
  storage: { marginTop: 16 },
  storageTitle: { fontSize: 13, lineHeight: lh(13), fontWeight: '600', marginBottom: 6 },
  bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden' },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 12,
    marginTop: 6,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 13, lineHeight: lh(13) },
  detail: { fontSize: 12, lineHeight: lh(12), marginTop: 2 },
  buttons: { marginTop: 20, gap: 10 },
});

export default SignOutSheet;
