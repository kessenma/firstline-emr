// Docs: https://docs.firstline.care/self-hosting/mobile-app/
// packages/shared/src/org/appLinks.ts
//
// Invite links (docs/features/app-invite-links-plan.md): one https link per
// organization that opens the iPhone app connected to its server, or the
// download page on firstline.care when the app isn't installed.
//
//   https://firstline.care/connect?server=<url-encoded server base URL>
//
// Only the server's address is in the link; it isn't secret. No `URL` here:
// React Native's URL polyfill lacks hostname/searchParams on Hermes.

/** Where invite links live. iOS opens the app for /connect on this host (applinks). */
export const APP_LINK_ORIGIN = "https://firstline.care";

/** Path of invite links on APP_LINK_ORIGIN. */
export const APP_LINK_CONNECT_PATH = "/connect";

const SERVER_BASE = /^(https?):\/\/([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?|\[[0-9a-f:.]+\])(:\d{1,5})?$/i;

/**
 * A server base URL from a link, normalized to scheme://host[:port] (lower-case, no
 * trailing slash), or null when it isn't one. Paths, user names, queries and other
 * schemes are refused, so a link can't smuggle in anything but an address.
 */
export function parseInviteServer(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().replace(/\/+$/, "");
  if (!v || v.length > 300) return null;
  const m = v.match(SERVER_BASE);
  if (!m) return null;
  const port = m[3] ?? "";
  if (port && Number(port.slice(1)) > 65535) return null;
  return `${m[1].toLowerCase()}://${m[2].toLowerCase()}${port}`;
}

/** host[:port] of a server base URL, for display. */
export function inviteServerHost(serverBaseUrl: string): string {
  return serverBaseUrl.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
}

/** The invite link for a server. Falls back to the trimmed input if it doesn't parse. */
export function appInviteLink(serverBaseUrl: string): string {
  const server = parseInviteServer(serverBaseUrl) ?? serverBaseUrl.trim().replace(/\/+$/, "");
  return `${APP_LINK_ORIGIN}${APP_LINK_CONNECT_PATH}?server=${encodeURIComponent(server)}`;
}

/** The app's own scheme link for a server, for pages where universal links don't fire. */
export function appSchemeConnectLink(serverBaseUrl: string): string {
  const server = parseInviteServer(serverBaseUrl) ?? serverBaseUrl.trim().replace(/\/+$/, "");
  return `firstline://connect?server=${encodeURIComponent(server)}`;
}

/** A ready-to-send invite message. */
export function appInviteMessage(orgName: string, serverBaseUrl: string): string {
  return (
    `Install the Firstline app and connect it to ${orgName}: ${appInviteLink(serverBaseUrl)}\n` +
    `Or type ${inviteServerHost(parseInviteServer(serverBaseUrl) ?? serverBaseUrl)} in the app.`
  );
}
