// apps/mobile/src/components/demo/DemoMediaLabel.tsx
//
// The words on a photo or voice note a demo visitor tried: "Demo: kept on this device,
// not uploaded" (demo plan D10). One component so the wording is the same in the chart
// and in the chat.

import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import type { MediaItem } from '@firstline/shared/media';
import { useThemeColors } from '../../contexts/ThemeContext';
import { DEMO_MEDIA_LABEL } from '../../services/demoMedia';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { MediaThumbnail } from '../ui/MediaThumbnail';

interface DemoMediaLabelProps {
  /** Text colour; defaults to the theme's secondary text. */
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  /** Cap for large text where the label sits on top of something small. */
  maxFontSizeMultiplier?: number;
}

export const DemoMediaLabel: React.FC<DemoMediaLabelProps> = ({
  color,
  style,
  numberOfLines,
  maxFontSizeMultiplier,
}) => {
  const colors = useThemeColors();
  return (
    <Text
      style={[styles.label, { color: color ?? colors.textSecondary }, style]}
      numberOfLines={numberOfLines}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      accessibilityRole="text"
    >
      {DEMO_MEDIA_LABEL}
    </Text>
  );
};

/** A media item that may be one a demo visitor tried. */
export type DemoAwareMediaItem = MediaItem & { demoLocal?: boolean };

interface DemoMediaTileProps {
  item: DemoAwareMediaItem;
  isSelected?: boolean;
  onPress?: () => void;
}

/**
 * A grid tile: the usual thumbnail, and for a demo item the label across its lower edge.
 * The full-screen viewer shows the same words as the item's caption.
 */
export const DemoMediaTile: React.FC<DemoMediaTileProps> = ({ item, isSelected = false, onPress }) => {
  const colors = useThemeColors();
  return (
    <View style={styles.tile}>
      <MediaThumbnail uri={item.uri} type={item.type} isSelected={isSelected} onPress={onPress} />
      {item.demoLocal && (
        <View
          style={[styles.strip, { backgroundColor: colors.surface, borderTopColor: colors.border }]}
          pointerEvents="none"
        >
          <DemoMediaLabel
            color={colors.text}
            style={styles.stripText}
            numberOfLines={3}
            maxFontSizeMultiplier={1.3}
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  label: {
    fontSize: typography.fontSize.xs,
  },
  tile: {
    flex: 1,
  },
  strip: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    // The thumbnail under it has rounded corners.
    borderBottomLeftRadius: borderRadius.md,
    borderBottomRightRadius: borderRadius.md,
  },
  stripText: {
    textAlign: 'center',
  },
});

export default DemoMediaLabel;
