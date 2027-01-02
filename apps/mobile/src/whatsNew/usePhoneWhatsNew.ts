// src/whatsNew/usePhoneWhatsNew.ts
//
// This person's What's new on this phone: the reader from the signed-in user (W2), the
// release from this app's marketing version and whether it is a test build (W3), and the two
// links at the bottom of the list (Q6, W8).

import { useMemo } from 'react';
import { whatsNewDocsUrl, type WhatsNewReader } from '@firstline/shared/whatsNew';
import { whatsNew } from './data';
import { phoneWhatsNew, type PhoneWhatsNew } from './rules';
import { thisIsATestBuild } from './testBuild';

/** The marketing version ("1.0.141"); react-native-device-info is loaded on first use. */
export function marketingVersion(): string {
  try {
    return String(require('react-native-device-info').default.getVersion() ?? '');
  } catch {
    return '';
  }
}

/** The server's What's new page (built by the web app, Phase 3B). */
export function webWhatsNewUrl(baseUrl: string | null | undefined): string | null {
  if (!baseUrl) return null;
  return `${baseUrl.replace(/\/+$/, '')}/whats-new`;
}

export interface PhoneWhatsNewState {
  view: PhoneWhatsNew;
  docsUrl: string;
}

export function usePhoneWhatsNew(reader: WhatsNewReader): PhoneWhatsNewState {
  return useMemo(() => {
    const view = phoneWhatsNew(whatsNew, marketingVersion(), thisIsATestBuild(), reader);
    // The release this app is, else the newest shown.
    const anchor = view.open.find((v) => !v.release.unreleased) ?? view.open[0];
    return { view, docsUrl: whatsNewDocsUrl(anchor?.release) };
  }, [reader]);
}
