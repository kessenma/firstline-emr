// apps/mobile/src/utils/admin/denyConfirm.ts
// What every deny confirmation in the phone admin says (same sentence as the web admin):
// denying takes the account off care teams and conversations; approving it again within
// DENIAL_RESTORE_DAYS puts them back (server: lib/account/approveAccounts.ts).
import { DENY_CONSEQUENCES_NOTE } from '@firstline/shared/user';
import { plural, t } from '@firstline/shared/i18n';

export { DENY_CONSEQUENCES_NOTE };

/** "Deny Sara Ali?" / "Deny 3 people?" followed by the consequences sentence. */
export function denyConfirmMessage(who: { name?: string; count?: number }): string {
  const name = who.name?.trim();
  const count = who.count ?? 1;
  const question = name ? t('Deny {name}?', { name }) : plural(count, { one: 'Deny # person?', other: 'Deny # people?' });
  return `${question} ${DENY_CONSEQUENCES_NOTE}`;
}
