// apps/mobile/src/utils/notifications/linkParse.ts
//
// A notice's `redirectTo` is a web path the server wrote (docs/features/notification-taps,
// D2). This turns it into a structured link the phone can route. Every form the server has
// ever written stays readable: old rows live in databases forever, so the old forms
// (`/admin/new-signups`, `/admin/user-feedback`, `/admin-dashboard?section=…`, `/missions/<id>`)
// parse next to the new ones (`/admin?section=…`, `/my-profile`).
//
// Pure: no React Native imports. No `URL`: React Native's polyfill has no searchParams or
// hostname on Hermes, so queries are read with a regex (as passwordResetLinkEmail did).

export type NoticeLink =
  /** `/patient/<id>`, optionally `?section=<web chart section>`. */
  | { kind: 'patient'; patientId: string; section?: string }
  /** `/messages`, `/messages/<thread id or slug>`. */
  | { kind: 'messages'; threadId?: string }
  /** `/messages/admin-notifications`: the staff bot's link for admin announcements. */
  | { kind: 'adminNotices' }
  /** `/my-cases`. */
  | { kind: 'myCases' }
  /** `/my-profile` (and `/profile`, the old admin form's suggestion); `twoFactor=again` asks to set up 2FA again. */
  | { kind: 'profile'; twoFactorAgain: boolean }
  /**
   * The web admin: `/admin`, `/admin?section=<web id>&email=…`, the old `/admin/<web id>` and
   * `/admin-dashboard?section=<phone id>&requestId=…`. `section` is the id as written (a web
   * id, or a phone id in the old dashboard form); the router resolves it.
   */
  | { kind: 'admin'; section?: string; email?: string; requestId?: string }
  /** `/missions/<id>` (old form; the server now writes `/my-profile` with the id in sourceId). */
  | { kind: 'mission'; missionId: string }
  /** `/anesthesia-settings/<mission id | org>`: a mission's Anesthesia settings (a screen on the phone). */
  | { kind: 'anesthesiaSettings'; scope: string; path: string }
  /** `/notifications`: the list itself (the push and staff bot fallback). */
  | { kind: 'notifications' }
  /** `/patient-dashboard`: the patient list (a staff bot fallback for patient messages). */
  | { kind: 'patientDashboard' }
  /** An absolute http(s) address on another host. */
  | { kind: 'web'; url: string }
  /** A path the phone doesn't know: it opens on the web. */
  | { kind: 'unknown'; path: string };

/** Push data values are strings, and the gateway sends '' for a missing one (G2): '' = absent. */
export function presentString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** One query parameter, decoded; undefined when absent, empty or not decodable. */
export function queryParam(query: string, name: string): string | undefined {
  const match = new RegExp(`(?:^|&)${name}=([^&#]*)`).exec(query);
  if (!match) return undefined;
  try {
    return presentString(decodeURIComponent(match[1].replace(/\+/g, ' ')));
  } catch {
    return undefined;
  }
}

/** One path segment, decoded; undefined when empty or not decodable. */
function segment(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return presentString(decodeURIComponent(value));
  } catch {
    return undefined;
  }
}

const ABSOLUTE = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)(.*)$/i;

function stripBase(base: string): string {
  return base.trim().replace(/\/+$/, '');
}

/**
 * The notice's link, or null when it has none. `serverBase` (the server this phone is signed in
 * to) lets an absolute link to the server's own pages route like its path.
 */
export function parseNoticeLink(raw: unknown, serverBase?: string | null): NoticeLink | null {
  let link = presentString(raw);
  if (!link) return null;

  const absolute = ABSOLUTE.exec(link);
  if (absolute) {
    const base = serverBase ? stripBase(serverBase) : '';
    if (base && link.toLowerCase().startsWith(`${base.toLowerCase()}/`)) {
      link = link.slice(base.length);
    } else if (base && link.toLowerCase() === base.toLowerCase()) {
      link = '/';
    } else {
      return { kind: 'web', url: link };
    }
  }
  if (!link.startsWith('/')) return { kind: 'unknown', path: `/${link}` };

  const withoutHash = link.split('#')[0];
  const queryAt = withoutHash.indexOf('?');
  const rawPath = queryAt >= 0 ? withoutHash.slice(0, queryAt) : withoutHash;
  const query = queryAt >= 0 ? withoutHash.slice(queryAt + 1) : '';
  const path = rawPath.replace(/\/+$/, '') || '/';
  const parts = path.split('/').filter(Boolean);
  const [first, second, ...rest] = parts;

  switch (first) {
    case 'patient': {
      const patientId = segment(second);
      if (!patientId || rest.length > 0) break;
      const section = queryParam(query, 'section');
      return section ? { kind: 'patient', patientId, section } : { kind: 'patient', patientId };
    }
    case 'messages': {
      if (!second) return { kind: 'messages' };
      if (rest.length > 0) break;
      if (second === 'admin-notifications') return { kind: 'adminNotices' };
      const threadId = segment(second);
      return threadId ? { kind: 'messages', threadId } : { kind: 'messages' };
    }
    case 'my-cases':
      if (second) break;
      return { kind: 'myCases' };
    case 'my-profile':
    case 'profile': {
      if (second) break;
      const twoFactor = queryParam(query, 'twoFactor');
      // The admin form's own example is `/profile?section=security`.
      const section = queryParam(query, 'section');
      return { kind: 'profile', twoFactorAgain: twoFactor === 'again' || section === 'security' };
    }
    case 'admin': {
      if (rest.length > 0) break;
      // Old form: `/admin/<web id>` (`/admin/new-signups`, `/admin/user-feedback`).
      const section = segment(second) ?? queryParam(query, 'section');
      return adminLink(section, query);
    }
    case 'admin-dashboard': {
      if (second) break;
      // Old form: `/admin-dashboard?section=profileUpdateRequests&requestId=…` (a phone id).
      return adminLink(queryParam(query, 'section'), query);
    }
    case 'missions': {
      const missionId = segment(second);
      if (!missionId || rest.length > 0) break;
      return { kind: 'mission', missionId };
    }
    case 'anesthesia-settings': {
      const scope = segment(second);
      if (!scope || rest.length > 0) break;
      return { kind: 'anesthesiaSettings', scope, path };
    }
    case 'notifications':
      if (second) break;
      return { kind: 'notifications' };
    case 'patient-dashboard':
      if (second) break;
      return { kind: 'patientDashboard' };
  }
  return { kind: 'unknown', path: withoutHash };
}

function adminLink(section: string | undefined, query: string): NoticeLink {
  const email = queryParam(query, 'email');
  const requestId = queryParam(query, 'requestId');
  return {
    kind: 'admin',
    ...(section ? { section } : {}),
    ...(email ? { email } : {}),
    ...(requestId ? { requestId } : {}),
  };
}
