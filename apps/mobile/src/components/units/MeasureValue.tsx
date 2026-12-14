// apps/mobile/src/components/units/MeasureValue.tsx
// A stored height, weight or temperature as the viewer reads it (Q74): in their units, and the
// value as entered on tap (tap again to go back), like the web's MeasureValue. Values already in
// the viewer's units show as they are. `displayMeasure` (shared visits/units.ts) holds the rules.
import React, { useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { displayMeasure, type UnitSystem } from '@firstline/shared/visits';

export const MeasureValue: React.FC<{
  value: number;
  unit: string | null | undefined;
  system: UnitSystem;
  /** Shown for units the helper doesn't convert. */
  fallback?: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
}> = ({ value, unit, system, fallback, style, testID }) => {
  const [showOriginal, setShowOriginal] = useState(false);
  const d = displayMeasure(value, unit, system);
  if (!d) {
    return (
      <Text style={style} testID={testID}>
        {fallback ?? `${value}${unit ? ` ${unit}` : ''}`}
      </Text>
    );
  }
  if (!d.converted) {
    return (
      <Text style={style} testID={testID}>
        {d.text}
      </Text>
    );
  }
  return (
    <Text
      style={[style, { textDecorationLine: 'underline', textDecorationStyle: 'dotted' }]}
      onPress={() => setShowOriginal((s) => !s)}
      accessibilityRole="button"
      accessibilityLabel={showOriginal ? `${d.original}, as entered` : `${d.text}, entered as ${d.original}`}
      accessibilityHint="Shows the value as it was entered"
      testID={testID}
    >
      {showOriginal ? `${d.original} (as entered)` : d.text}
    </Text>
  );
};

export default MeasureValue;
