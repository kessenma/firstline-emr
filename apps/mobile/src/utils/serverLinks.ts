// apps/mobile/src/utils/serverLinks.ts
//
// Opening a link that came from a server: a link in an admin notice, a mission's website or
// map link, the address of a stored file, the staff bot's start link. The text of such a link
// is written by someone else, so before it is handed to the system its scheme is checked
// against a short list:
//
//   https:      always
//   http:       only when the server this phone is signed in to is itself reached over http
//               (a local or in-house server; its files and links are then http too)
//   tel:, mailto:
//   firstline:  the app's own links
//
// Anything else is not opened: another app's scheme, `javascript:`, `file:`, `intent:`, and
// text with no scheme at all. This is the one place that decides; screens call
// `openServerLink` instead of `Linking.openURL` for such links.
//
// Links the app builds itself (the docs, the server's own pages, an authenticator setup link,
// the system settings) are not server links and do not come through here.
//
// No `URL` here: React Native's URL polyfill lacks hostname on Hermes.

import { Alert, Linking } from 'react-native';
import { getBaseUrl } from '../config';

/** Said to the person when a link is not opened. */
export const LINK_NOT_OPENED_MESSAGE = "This link can't be opened from the app.";

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
// A web address: the scheme, `//`, then a host that starts with a letter, a digit or `[`.
const WEB_ADDRESS = /^https?:\/\/[a-z0-9[]/i;
const ALWAYS = ['https:', 'tel:', 'mailto:', 'firstline:'];

/** The scheme of a link in lower case with its colon (`https:`), or null when it has none. */
export function linkScheme(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const match = SCHEME.exec(url.trim());
  return match ? `${match[1].toLowerCase()}:` : null;
}

/** The schemes a server link may have, given the address of the server in use. */
export function serverLinkSchemes(serverAddress: string | null | undefined): string[] {
  return linkScheme(serverAddress) === 'http:' ? [...ALWAYS, 'http:'] : ALWAYS;
}

/**
 * The link as it may be opened (trimmed), or null when it may not be: no scheme, a scheme
 * that is not on the list, a web address without a host, or a line break or other control
 * character anywhere in it.
 */
export function openableServerLink(url: unknown, serverAddress: string | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  const link = url.trim();
  // eslint-disable-next-line no-control-regex
  if (link.length === 0 || /[\u0000-\u001f\u007f\s]/.test(link)) return null;
  const scheme = linkScheme(link);
  if (scheme === null || !serverLinkSchemes(serverAddress).includes(scheme)) return null;
  if ((scheme === 'https:' || scheme === 'http:') && !WEB_ADDRESS.test(link)) return null;
  return link;
}

/**
 * Opens a link a server sent, when its scheme is on the list. Answers whether it was opened:
 * false for a link that is refused and for one the system could not open. Never throws.
 */
export async function openServerLink(url: unknown): Promise<boolean> {
  const link = openableServerLink(url, getBaseUrl());
  if (link === null) {
    console.warn('[serverLinks] not opened: the scheme is not on the list:', linkScheme(url) ?? 'none');
    return false;
  }
  try {
    await Linking.openURL(link);
    return true;
  } catch {
    console.warn('[serverLinks] the system could not open a link with the scheme', linkScheme(link));
    return false;
  }
}

/** The same, and tells the person when the link was not opened. */
export async function openServerLinkOrSay(url: unknown): Promise<boolean> {
  const opened = await openServerLink(url);
  if (!opened) Alert.alert('Link not opened', LINK_NOT_OPENED_MESSAGE);
  return opened;
}
