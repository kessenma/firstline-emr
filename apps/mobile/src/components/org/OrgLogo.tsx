// apps/mobile/src/components/org/OrgLogo.tsx
//
// The logo of the organization whose server the app points at, as a rounded square.
// Falls back to the Firstline mark when there is no logo, nothing is cached yet, or
// the image fails to load. Web twin: apps/web/components/org/OrgLogo.tsx.

import React, { useState } from 'react';
import { Image, type ImageStyle, type StyleProp } from 'react-native';
import { FirstlineMark } from '../icons/FirstlineMark';
import { useOrgProfile } from '../../hooks/useOrgProfile';

interface OrgLogoProps {
  /** Rendered width and height in dp (a width/height in `style` wins). */
  size?: number;
  /** Tint for the Firstline mark fallback (the organization logo is never tinted). */
  color?: string;
  style?: StyleProp<ImageStyle>;
  /**
   * Show this logo instead of the active server's (e.g. a server being confirmed before
   * switching to it). Null shows the Firstline mark.
   */
  uri?: string | null;
  /** Accessibility label to go with `uri`. */
  label?: string;
}

export const OrgLogo: React.FC<OrgLogoProps> = ({ size = 72, color, style, uri, label }) => {
  const active = useOrgProfile();
  const logoUri = uri !== undefined ? uri : active.logoUri;
  const displayName = uri !== undefined ? (label ?? '') : active.displayName;
  // Remember which image failed, so a new logo gets a fresh try.
  const [failedUri, setFailedUri] = useState<string | null>(null);

  if (!logoUri || failedUri === logoUri) {
    return <FirstlineMark size={size} color={color} style={style} />;
  }

  return (
    <Image
      source={{ uri: logoUri }}
      style={[{ width: size, height: size, borderRadius: Math.round(size * 0.22) }, style]}
      resizeMode="cover"
      accessibilityRole="image"
      accessibilityLabel={displayName}
      onError={() => setFailedUri(logoUri)}
    />
  );
};

export default OrgLogo;
