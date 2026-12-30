// apps/mobile/src/components/admin/sections/appearance/AppearanceLogos.tsx
//
// The three logo slots on the phone (admin parity M6d), as the web's AppearanceLogos: square
// (every server had it), wide (the signed-out header) and one for dark backgrounds. Each slot
// shows the current picture on a light and a dark tile, uploads a new one from Photos or Files
// (the phone's existing pickers) and removes it after asking.

import React, { useState } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, Trash2, Upload } from 'lucide-react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { lightColors, darkColors } from '../../../../utils/colors';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { OrgLogo } from '../../../org/OrgLogo';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import {
  LOGO_SLOTS,
  logoFileFrom,
  logoPath,
  logosPresent,
  type LogoSlot,
} from '../../../../utils/admin/appearance';
import type { PickedFile } from '../../../../utils/admin/orgAdminRequest';
import type { AppearanceViewModel } from '../../../../viewModels/admin/useAppearanceViewModel';

interface Props {
  vm: AppearanceViewModel;
  /** Turns a relative logo address into one the phone can load. */
  absolute: (path: string | null) => string | null;
  locked: boolean;
}

/** Asks Photos or Files for one image; null when the person cancels. */
async function chooseImage(source: 'photos' | 'files'): Promise<PickedFile | null> {
  if (source === 'photos') {
    const result = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1 });
    const asset = result.assets?.[0];
    if (!asset) return null;
    const made = logoFileFrom(asset);
    if ('error' in made) throw new Error(made.error);
    return made.file;
  }
  try {
    // The picker's own type names: a MIME string greys out every file on iOS.
    const [file] = await pick({ type: [types.images] });
    if (!file) return null;
    const made = logoFileFrom(file);
    if ('error' in made) throw new Error(made.error);
    return made.file;
  } catch (err) {
    if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) return null;
    throw err;
  }
}

function Tile({ dark, wide, label, children }: { dark?: boolean; wide?: boolean; label: string; children: React.ReactNode }) {
  const colors = useThemeColors();
  return (
    <View style={styles.tileBox}>
      <View
        style={[
          styles.tile,
          wide && styles.tileWide,
          { backgroundColor: dark ? darkColors.background : lightColors.surface, borderColor: colors.border },
        ]}
      >
        {children}
      </View>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

export function AppearanceLogos({ vm, absolute, locked }: Props) {
  const colors = useThemeColors();
  const [removing, setRemoving] = useState<LogoSlot | null>(null);
  const has = logosPresent(vm.profile);
  const name = vm.profile?.displayName ?? 'Firstline';
  const square = absolute(logoPath(vm.profile, 'square'));
  const darkSquare = absolute(logoPath(vm.profile, 'dark')) ?? square;
  const wide = absolute(logoPath(vm.profile, 'wide'));

  const upload = (slot: LogoSlot) => {
    const go = async (source: 'photos' | 'files') => {
      try {
        const file = await chooseImage(source);
        if (file) await vm.uploadLogo(file, slot);
      } catch (err) {
        Alert.alert('Logo not uploaded', err instanceof Error ? err.message : 'Could not pick the image.');
      }
    };
    Alert.alert('Upload a logo', 'PNG, JPEG or WebP, up to 5 MB.', [
      { text: 'Photos', onPress: () => void go('photos') },
      { text: 'Files', onPress: () => void go('files') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const previews: Record<LogoSlot, React.ReactNode> = {
    square: (
      <>
        <Tile label="Light">
          <OrgLogo size={72} uri={square} label={name} color={lightColors.text} />
        </Tile>
        <Tile label="Dark" dark>
          <OrgLogo size={72} uri={darkSquare} label={name} color={darkColors.text} />
        </Tile>
      </>
    ),
    wide: (
      <>
        <Tile label="Light" wide>
          {wide ? (
            <Image source={{ uri: wide }} style={styles.wideImage} resizeMode="contain" accessibilityLabel={name} />
          ) : (
            <Text style={[styles.caption, { color: lightColors.textSecondary }]}>Square logo and name</Text>
          )}
        </Tile>
        <Tile label="Dark" wide dark>
          {wide ? (
            <Image source={{ uri: wide }} style={styles.wideImage} resizeMode="contain" accessibilityLabel={name} />
          ) : (
            <Text style={[styles.caption, { color: darkColors.textSecondary }]}>Square logo and name</Text>
          )}
        </Tile>
      </>
    ),
    dark: (
      <Tile label="Dark theme" dark>
        {has.dark ? (
          <OrgLogo size={72} uri={darkSquare} label={name} color={darkColors.text} />
        ) : (
          <Text style={[styles.caption, styles.center, { color: darkColors.textSecondary }]}>
            The square logo shows here
          </Text>
        )}
      </Tile>
    ),
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="appearance-logos">
      <Text style={[styles.cardTitle, { color: colors.text }]}>Logos</Text>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>
        Up to three logos. Only the square one is needed; the others fall back to it.
      </Text>
      {LOGO_SLOTS.map(({ slot, title, hint }) => (
        <View key={slot} style={[styles.slot, { borderTopColor: colors.border }]} testID={`logo-slot-${slot}`}>
          <Text style={[styles.bodyStrong, { color: colors.text }]}>{title}</Text>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{hint}</Text>
          <View style={styles.tiles}>{previews[slot]}</View>
          {slot === 'square' && vm.paddedNotice ? (
            <View style={styles.notice}>
              <AlertTriangle size={16} color={colors.warningText} />
              <Text style={[styles.caption, styles.flex, { color: colors.warningText }]}>
                Your image wasn’t square, so it was padded with transparent space. Upload a square image for a closer fit.
              </Text>
            </View>
          ) : null}
          {slot === 'wide' && vm.wideNotice ? (
            <View style={styles.notice}>
              <AlertTriangle size={16} color={colors.warningText} />
              <Text style={[styles.caption, styles.flex, { color: colors.warningText }]}>
                This image is less than twice as wide as it is tall, so it shows quite small in a header.
              </Text>
            </View>
          ) : null}
          <View style={styles.buttons}>
            <Button
              variant={slot === 'square' ? 'primary' : 'outline'}
              size="sm"
              leftIcon={Upload}
              loading={vm.uploadingLogo === slot}
              disabled={locked || vm.uploadingLogo !== null}
              onPress={() => upload(slot)}
              testID={`logo-upload-${slot}`}
            >
              {has[slot] ? 'Upload a new one' : 'Upload'}
            </Button>
            {has[slot] ? (
              <Button
                variant="outline"
                size="sm"
                leftIcon={Trash2}
                loading={vm.removingLogo === slot}
                disabled={locked || vm.removingLogo !== null}
                onPress={() => setRemoving(slot)}
                testID={`logo-remove-${slot}`}
              >
                Remove
              </Button>
            ) : null}
          </View>
        </View>
      ))}
      <ConfirmDialog
        visible={removing !== null}
        title="Remove this logo?"
        message={
          removing === 'square'
            ? 'Pages, phones and chart exports show the Firstline mark again until you upload a new one.'
            : 'Pages use the square logo there again.'
        }
        variant="danger"
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const slot = removing;
          setRemoving(null);
          if (slot) void vm.removeLogo(slot);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
  cardTitle: { ...typeStyles.cardTitle },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  center: { textAlign: 'center', paddingHorizontal: spacing.xs },
  flex: { flex: 1 },
  slot: { borderTopWidth: 1, paddingTop: spacing.md, gap: spacing.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tileBox: { alignItems: 'center', gap: 4 },
  tile: {
    width: 96,
    height: 96,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileWide: { width: 200, height: 72, paddingHorizontal: spacing.sm },
  wideImage: { width: 180, height: 40 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
