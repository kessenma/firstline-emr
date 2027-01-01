// apps/mobile/src/utils/anesthesia/settingsWords.ts
// Marks for the translators: the fixed sentences of a mission's Anesthesia settings page that
// the phone draws through `said()` (utils/anesthesia/reader.ts), the way the record's other
// screens mark theirs (`RECORD_SENTENCES`).
//
// This is not a second wording. The page reads every sentence from the shared file
// (@firstline/shared/anesthesia, settingsPage.ts), which stays English. The list of texts is
// made from `msg('…')` written out, so each sentence is written out here once more, and
// `__tests__/anesthesiaSettingsWords.test.ts` holds this list against the shared constants in
// both directions: a sentence changed there fails here.
//
// The web page writes its small words (a button, "Default: …", "Offer …") in its own file,
// where the build-time marker reads them. The phone says the same text letter for letter,
// with the same name for a value, so one row of the translators' list serves both apps
// (`components/anesthesia-settings/__tests__/sameWordsAsWeb.test.tsx` reads the web's file).
//
// Not marked yet, and drawn as the shared file gives them (English):
//   - sentences built around a value ("Level: …", "3 people, 2 local staff",
//     "Last changed by …", "Ask an admin of …", the built-in minutes' draft note, the lines of
//     what an admin holds, why a place cannot be added): the shared builders take no reader yet;
//   - the read-only sentence for a member and the leads' labels: they name the mission's
//     marks, which are spelt in one shared file only;
//   - what a person typed (a place added to the list, a name, a role) and what the server
//     said in its own words: never marked.
import { msg, t, type MessageDescriptor } from '@firstline/shared/i18n';

/**
 * "Default", or "Default: off" once the mission's own value differs: the web page's two rows.
 * The built-in value's words come as the shared file gives them.
 */
export function defaultMarkShown(isDefault: boolean, words: string): string {
  return isDefault ? t('Default') : t('Default: {words}', { words });
}

/** What a place's switch is called, as on the web. A place a person typed stays as typed. */
export function offerPlaceShown(label: string): string {
  return t('Offer {label}', { label });
}

/** What the button that takes an added place off the list is called, as on the web. */
export function removePlaceShown(label: string): string {
  return t('Remove {label}', { label });
}

export const SETTINGS_SENTENCES: readonly MessageDescriptor[] = [
  // The screen and the ways in.
  msg('Anesthesia settings'),
  // What the server said about changing the settings.
  msg('Asking the server whether you can change these settings.'),
  msg('A connection is needed to change these settings. Nothing is kept to send later. What you see is what this phone holds.'),
  msg('Try again'),
  msg('This mission is completed. Its settings can be read, and only an admin can still change them.'),
  // The settings block.
  msg('Settings for this mission'),
  msg('Settings for this organization'),
  msg('Nobody has changed these yet. What you see are the built-in defaults.'),
  msg('On'),
  msg('Off'),
  msg('Drip totals: show a worked-out figure'),
  msg('When a drip is stopped, a person types the total that was given. With this on, a figure worked out from the charted rates and times shows beside that field, and one tap takes it. Nothing is filled in for them. No screen charts a drip yet, so this changes nothing today.'),
  msg('Theatre list: show the last round'),
  msg('On a case that is running or in recovery, the Theatre list shows the last charted round and how long ago it was charted, as plain text.'),
  msg('Minutes between rounds in recovery'),
  msg("How often rounds are charted in recovery on this mission. It is kept for the record's recovery screen, which does not use it yet. It is not an alarm: nothing sounds and nothing is coloured."),
  msg('minutes'),
  msg('Where patients go after a case'),
  msg('The places offered when someone charts where a patient went. Switch a place off to leave it out, or add one of your own.'),
  msg("Draft, not yet checked by a clinician. It stays marked so until this mission's list is saved here."),
  msg('Remove'),
  msg('Add a place'),
  msg('Add'),
  msg('Use this list as it is'),
  msg("Saving keeps this list as this mission's own."),
  // Saving.
  msg('Save settings'),
  msg('Saving...'),
  msg('Saved.'),
  msg('Keep at least one place on the list.'),
  msg('Your change was not saved. What you set is still shown here, so you can copy it.'),
  msg('Could not save. Check the connection and try again: what you set is still here.'),
  // The team.
  msg('Team on this mission'),
  msg('An organization that keeps no missions has no mission team to show.'),
  msg('A level is what is stated on the account. It is a label: nobody is asked for it here, and it changes nothing a person may do.'),
  msg("Each person's level shows when this phone has a connection."),
  msg('Nobody is on this mission yet.'),
  msg('No specialty on the account'),
  msg('Local staff'),
  // What an admin holds, and the drugs sheet.
  msg('Set for the whole organization'),
  msg('The drug list is edited on the web, where there is room for it. Its history is on the web too.'),
  msg('Case templates are edited on the web, where there is room for them. Their history is on the web too.'),
  msg('An admin picks the limit table in the admin dashboard, on the web or in this app.'),
  msg('Drugs on this mission'),
  msg('The drugs sheet of a mission is not built yet. It will be reached from here.'),
];
