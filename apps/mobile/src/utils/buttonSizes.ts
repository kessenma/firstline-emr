// apps/mobile/src/utils/buttonSizes.ts
// Sizes of the shared Button (components/ui/Button.tsx) from the shared spec
// (`buttonSizeSpecs[size].phone`, packages/shared/src/theme/buttons.ts, plan D8): heights
// sm 36 / md 44 (48 on Android) / lg 52, square icon sizes, and hitSlop so the small sizes still
// reach the touch target (44 pt iOS, 48 dp Android). Pure (the platform is a parameter) so both
// platforms are tested.
//
// Label buttons get a MIN height, not a fixed one: with a large text size the label wraps or
// grows and the button grows with it instead of clipping it. Icon buttons are fixed squares
// (their icon does not scale with the text size).

import type { Insets, ViewStyle } from 'react-native';
import { buttonSizeSpecs, type ButtonSize as SpecSize } from '@firstline/shared/theme';

export type { SpecSize as ButtonSpecSize };

/** Icon-only sizes: a square button that must carry an accessibilityLabel. */
export const ICON_BUTTON_SIZES = ['icon-sm', 'icon', 'icon-lg'] as const;
export type IconButtonSize = (typeof ICON_BUTTON_SIZES)[number];
export type LabelButtonSize = Exclude<SpecSize, IconButtonSize>;

/** Old size names that still work: `default` = md. New code passes the spec size. */
export const LEGACY_SIZE = {
  /** @deprecated Use `md` (or leave size out). */
  default: 'md',
} as const satisfies Record<string, SpecSize>;

export type ButtonSizeName = SpecSize | keyof typeof LEGACY_SIZE;

type OS = 'ios' | 'android' | string;

export function sizeOf(size: ButtonSizeName): SpecSize {
  return size in LEGACY_SIZE ? LEGACY_SIZE[size as keyof typeof LEGACY_SIZE] : (size as SpecSize);
}

export function isIconSize(size: ButtonSizeName): size is IconButtonSize {
  return (ICON_BUTTON_SIZES as readonly string[]).includes(size);
}

/** Drawn height on this platform (Android md and icon are 48 dp). */
export function buttonHeight(size: ButtonSizeName, os: OS): number {
  const p = buttonSizeSpecs[sizeOf(size)].phone;
  return os === 'android' && p.androidHeight ? p.androidHeight : p.height;
}

/** The box: min height + horizontal padding for label sizes, a fixed square for icon sizes. */
export function buttonBoxStyle(size: ButtonSizeName, os: OS): ViewStyle {
  const s = sizeOf(size);
  const p = buttonSizeSpecs[s].phone;
  const h = buttonHeight(s, os);
  if (isIconSize(s)) return { width: h, height: h, paddingHorizontal: 0 };
  return { minHeight: h, paddingHorizontal: p.paddingX ?? 16, paddingVertical: 4 };
}

/** Extra touch area for the sizes drawn below the touch target (sm, icon-sm). */
export function buttonHitSlop(size: ButtonSizeName, os: OS): Insets | undefined {
  const slop = buttonSizeSpecs[sizeOf(size)].phone.hitSlop;
  if (!slop) return undefined;
  const v = os === 'android' ? slop.android : slop.ios;
  return { top: v, bottom: v, left: v, right: v };
}

/** Icon size in the button (16, 20 on the large sizes). */
export function buttonIconSize(size: ButtonSizeName): number {
  return buttonSizeSpecs[sizeOf(size)].phone.icon;
}

/** Which label style a size takes (icon sizes have no label; `md` for any text they get). */
export function labelStyleName(size: ButtonSizeName): 'buttonSm' | 'buttonMd' | 'buttonLg' {
  const s = sizeOf(size);
  if (s === 'sm' || s === 'icon-sm') return 'buttonSm';
  if (s === 'lg' || s === 'icon-lg') return 'buttonLg';
  return 'buttonMd';
}
