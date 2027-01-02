// apps/mobile/src/i18n/Turned.tsx
//
// An icon that points along the reading direction (back, send), turned round in a right-to-left
// run. The turn sits on a View around the icon: given to the icon itself as `style`, the svg
// took the turn but drew nothing (seen on an iOS simulator in Arabic: the chart's back and send
// arrows were gone). In a left-to-right run the icon is handed back as it is, with no View.
import React from 'react';
import { View } from 'react-native';
import { turnsWithDirection } from './neverMirrors';

export function Turned({ children }: { children: React.ReactNode }): React.ReactElement {
  const turn = turnsWithDirection();
  return turn ? <View style={turn}>{children}</View> : <>{children}</>;
}
