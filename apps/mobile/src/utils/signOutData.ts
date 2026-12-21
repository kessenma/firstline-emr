// apps/mobile/src/utils/signOutData.ts
//
// Sign-out can also remove this phone's patient data (the local database). The question
// is asked on every sign-out from the profile screen; which answer comes first depends on
// whether more than one account has used this phone: then removing is the suggested
// answer, otherwise keeping it is (the same person signing in again works offline at once).
// Pure, so it is tested.

/** How a sign-in is remembered for counting accounts: server and user id. */
export function accountEntry(server: string, userId: string): string {
  return `${server}|${userId}`;
}

/** Most accounts remembered; only "one or more than one" matters. */
const MAX_ACCOUNTS = 20;

/** The remembered list with one more sign-in (no duplicates, newest last, bounded). */
export function withAccount(list: readonly string[], entry: string): string[] {
  const next = list.filter((e) => e !== entry);
  next.push(entry);
  return next.slice(-MAX_ACCOUNTS);
}

/** Read the remembered list back; anything unreadable counts as empty. */
export function parseAccounts(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((e): e is string => typeof e === 'string' && !!e) : [];
  } catch {
    return [];
  }
}

/**
 * Distinct accounts that signed in on this phone: the remembered list plus the last user
 * per server (installs from before the list existed know only those).
 */
export function countAccounts(
  recorded: readonly string[],
  lastUserByServer: Record<string, string>,
): number {
  const all = new Set(recorded);
  for (const [server, userId] of Object.entries(lastUserByServer)) {
    if (userId) all.add(accountEntry(server, userId));
  }
  return all.size;
}

export type SignOutChoice = 'keep' | 'remove' | 'cancel';

export interface SignOutQuestion {
  title: string;
  message: string;
  /** In display order. `preferred` marks the suggested answer (bold on iOS). */
  buttons: { text: string; value: SignOutChoice; style?: 'cancel' | 'destructive'; preferred?: boolean }[];
}

export const REMOVE_DATA_LABEL = "Remove this phone's patient data";

export function signOutQuestion(accountsOnPhone: number): SignOutQuestion {
  const shared = accountsOnPhone > 1;
  const message = shared
    ? 'More than one account has used this phone. Remove the patient data stored on it when ' +
      "you sign out? It downloads again at the next sign-in."
    : 'Patient data stays on this phone so you can work offline when you sign in again. ' +
      'Remove it if someone else will use this phone.';
  const remove = {
    text: 'Sign out and remove data',
    value: 'remove' as const,
    style: 'destructive' as const,
    preferred: shared,
  };
  const keep = { text: shared ? 'Sign out, keep data' : 'Sign out', value: 'keep' as const, preferred: !shared };
  return {
    title: 'Sign out?',
    message,
    // The suggested answer comes last: the right-hand (Android) or bottom (iOS) button.
    buttons: [
      { text: 'Cancel', value: 'cancel', style: 'cancel' },
      ...(shared ? [keep, remove] : [remove, keep]),
    ],
  };
}
