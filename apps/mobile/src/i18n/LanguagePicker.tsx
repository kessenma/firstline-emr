// apps/mobile/src/i18n/LanguagePicker.tsx
//
// The language row of Settings (docs/features/languages, README → Admin and user
// experience). It draws nothing in an English-only build, and nothing while fewer than two
// languages are offered.
//
// The row itself, with the language store behind it, lives in `LanguageRow.tsx` and is
// loaded only in a build that looks its text up. An English-only build (and every test of a
// screen that holds this picker) never loads it.
import React from 'react';
import { buildIsMarked } from './buildMark';

export function LanguagePicker(): React.ReactElement | null {
  if (!buildIsMarked()) return null;
  const { LanguageRow } = require('./LanguageRow') as typeof import('./LanguageRow');
  return <LanguageRow />;
}
