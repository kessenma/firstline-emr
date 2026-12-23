// apps/mobile/src/i18n/LanguagePicker.tsx
//
// The language row of Settings (docs/features/languages, README → Admin and user
// experience). It draws nothing in an English-only build, and nothing while fewer than two
// languages are offered.
//
// The row itself, with the language store behind it, lives in `LanguageRow.tsx` and is
// loaded only in a build that looks its text up. An English-only build (and every test of a
// screen that holds this picker) never loads it, and an English-only bundle does not hold it.
import React from 'react';
import { buildIsMarked } from './buildMark';

// The build constant (see buildLanguages.ts), named here so the bundler can leave the row out.
declare const __FIRSTLINE_UI_LANGUAGES__: string | undefined;

export function LanguagePicker(): React.ReactElement | null {
  // One `if` on the constant, with the row in its `else`: in an English-only bundle the
  // bundler sees that the `else` is never reached and leaves `LanguageRow.tsx` out.
  if (typeof __FIRSTLINE_UI_LANGUAGES__ === 'string' && __FIRSTLINE_UI_LANGUAGES__ === 'en') {
    return null;
  } else {
    if (!buildIsMarked()) return null;
    const { LanguageRow } = require('./LanguageRow') as typeof import('./LanguageRow');
    return <LanguageRow />;
  }
}
