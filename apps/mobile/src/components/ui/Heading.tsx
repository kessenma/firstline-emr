// apps/mobile/src/components/ui/Heading.tsx
// A heading: a type role by level, announced as a header by VoiceOver/TalkBack.
//
//   <Heading>Welcome back</Heading>                 page title (level 1)
//   <Heading level={2}>Demographics</Heading>       section / sheet title
//   <Heading level={3}>Medicines</Heading>          card / group title
//
// Big text: a heading never breaks inside a word ("Welco / me", audit M9). For string
// children the text scale is capped at the largest one where the longest word still fits the
// width (`wordFitFontScale`), and never above `maxFontSizeMultiplier` when one is given.
// The width defaults to the window minus `horizontalInset` (both sides together).

import React, { forwardRef } from 'react';
import { Text as RNText, useWindowDimensions } from 'react-native';
import { Text, type TextProps } from './Text';
import { headingRoleForLevel, typeStyles, type TypeStyleName } from '../../theme/typography';
import { wordFitFontScale } from '../../utils/textScale';

export interface HeadingProps extends TextProps {
  /** 1 = page title, 2 = section title, 3 = card title. Ignored when `role` is given. */
  level?: 1 | 2 | 3;
  /** Width the heading gets, in points. Default: window width minus `horizontalInset`. */
  fitWidth?: number;
  /** Space taken by padding on both sides when `fitWidth` is not given. Default 32. */
  horizontalInset?: number;
}

/** The text of a heading when it is plain text (string or number children), else null. */
export function plainHeadingText(children: React.ReactNode): string | null {
  const parts = React.Children.toArray(children);
  if (parts.length === 0) return null;
  if (!parts.every((p) => typeof p === 'string' || typeof p === 'number')) return null;
  return parts.join('');
}

export const Heading = forwardRef<RNText, HeadingProps>(
  (
    { level = 1, role, fitWidth, horizontalInset = 32, maxFontSizeMultiplier, children, ...props },
    ref,
  ) => {
    const { width } = useWindowDimensions();
    const headingRole: TypeStyleName = role ?? headingRoleForLevel[level];
    const text = plainHeadingText(children);
    const fontSize = typeStyles[headingRole].fontSize ?? 16;
    const cap =
      text === null
        ? maxFontSizeMultiplier
        : wordFitFontScale(
            text,
            fontSize,
            fitWidth ?? width - horizontalInset,
            maxFontSizeMultiplier ?? undefined,
          );
    return (
      <Text
        ref={ref}
        role={headingRole}
        accessibilityRole="header"
        lineBreakStrategyIOS="push-out"
        textBreakStrategy="balanced"
        maxFontSizeMultiplier={cap}
        {...props}
      >
        {children}
      </Text>
    );
  },
);

Heading.displayName = 'Heading';
