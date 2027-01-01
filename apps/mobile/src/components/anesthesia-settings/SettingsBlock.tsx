// apps/mobile/src/components/anesthesia-settings/SettingsBlock.tsx
// The four settings of a mission's Anesthesia settings page, as the phone draws them: the same
// words in the same order as the web page (@firstline/shared/anesthesia, settingsPage.ts).
//
// Each setting is a sentence with its control under it, so the sentence keeps the full width
// at any text size. A control can be changed only while the server has said this person may
// change the settings (`canEdit`): before it answered, without a connection, and for a person
// it refused, every control shows what is in force and does not move.
//
// Nothing here is a dose, a rate or a limit, and no sentence proposes one. The minutes field
// shows the mission's own setting, as typed; it is never rounded or changed for the person.
import React from 'react';
import { StyleSheet, Switch, TextInput, View } from 'react-native';
import {
  ADD_A_PLACE,
  ADD_PLACE_BUTTON,
  ASKING_THE_SERVER,
  DESTINATIONS_DRAFT_NOTE,
  LIST_KEPT_AS_OWN,
  MINUTES_WORD,
  NEEDS_A_CONNECTION,
  READ_ONLY_COMPLETED,
  READ_ONLY_MEMBER,
  RECOVERY_MINUTES_DRAFT_NOTE,
  REMOVE_PLACE_BUTTON,
  SAVE_SETTINGS,
  SAVING_SETTINGS,
  SETTINGS_ARE_DEFAULTS,
  SETTINGS_SAVED,
  SETTING_WORDS,
  TRY_AGAIN,
  USE_LIST_AS_IT_IS,
  lastChangedLine,
  missionAnesthesiaDefaults,
  settingsBlockTitle,
  switchStateWord,
  type SettingWords,
} from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../contexts/ThemeContext';
import type { MissionSettingsOnPhone } from '../../hooks/useAnesthesiaMissionSettings';
import { typeStyles } from '../../theme/typography';
import { said } from '../../utils/anesthesia/reader';
import { formatWhen } from '../../utils/anesthesia/settingsPage';
import { defaultMarkShown, offerPlaceShown, removePlaceShown } from '../../utils/anesthesia/settingsWords';
import { borderRadius, spacing } from '../../utils/theme';
import { Button } from '../ui/Button';
import { Text } from '../ui/Text';
import { Block, Note, Rule } from './parts';

type Page = Pick<
  MissionSettingsOnPhone,
  'mission' | 'inForce' | 'draft' | 'confirmList' | 'ask' | 'canEdit' | 'canSave' | 'save' | 'newPlace' | 'placeError' | 'on'
>;

/**
 * The knob of a switch, in a tone that stands out from its track in both themes and both
 * states: the "on" track is the theme's strongest tone (near black in light, white in dark),
 * so the knob on it takes the tone that is read on top of that one.
 */
export function thumbColor(colors: { white: string; primaryForeground: string }, on: boolean): string {
  return on ? colors.primaryForeground : colors.white;
}

/** What the server said about changing the settings, as one sentence; nothing when the person may. */
function ServerLine({ page }: { page: Page }) {
  const { ask, mission, on } = page;
  if (ask.phase === 'asking') return <Note testID="anesthesia-settings-asking">{said(ASKING_THE_SERVER)}</Note>;
  if (ask.phase === 'unreachable') {
    return (
      <Note alert testID="anesthesia-settings-no-connection">
        <Text role="reading">{said(NEEDS_A_CONNECTION)}</Text>
        <Button variant="outline" onPress={on.retry} style={styles.start} testID="anesthesia-settings-retry">
          {said(TRY_AGAIN)}
        </Button>
      </Note>
    );
  }
  if (ask.phase === 'answered' && ask.canEdit) return null;
  // The member's sentence names the mission's mark, whose words are being renamed: it is
  // drawn as the shared file spells it and has no row for the translators yet.
  const readOnly = mission.completed ? said(READ_ONLY_COMPLETED) : READ_ONLY_MEMBER;
  // A refusal that came with a sentence of its own is shown as it came.
  const sentence = ask.phase === 'refused' && ask.status === 403 && ask.message ? ask.message : readOnly;
  return <Note testID="anesthesia-settings-read-only">{sentence}</Note>;
}

function SwitchSetting({
  id,
  words,
  checked,
  isDefault,
  disabled,
  onChange,
}: {
  id: 'dripFigure' | 'listLastRound';
  words: SettingWords;
  checked: boolean;
  isDefault: boolean;
  disabled: boolean;
  onChange(next: boolean): void;
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.setting} testID={`anesthesia-setting-${id}`}>
      <Text role="cardTitle">{said(words.label)}</Text>
      <Text role="reading" color="secondary">
        {said(words.help)}
      </Text>
      <View style={styles.control}>
        <Switch
          value={checked}
          disabled={disabled}
          onValueChange={onChange}
          trackColor={{ false: colors.border, true: colors.primary }}
          thumbColor={thumbColor(colors, checked)}
          ios_backgroundColor={colors.border}
          accessibilityLabel={said(words.label)}
          accessibilityHint={said(words.help)}
          testID={`anesthesia-setting-${id}-switch`}
        />
        <Text role="bodyStrong" testID={`anesthesia-setting-${id}-state`}>
          {said(switchStateWord(checked))}
        </Text>
        <Text role="label" color="secondary">
          {defaultMarkShown(isDefault, words.defaultWords)}
        </Text>
      </View>
    </View>
  );
}

export function SettingsBlock({ page }: { page: Page }) {
  const colors = useThemeColors();
  const { mission, inForce, draft, save, canEdit, on } = page;
  const saving = save.phase === 'saving';
  const disabled = !canEdit || saving;
  const listIsDraft = inForce.settings.destinations.length === 0;
  const changed = lastChangedLine(inForce.changedByName, inForce.changedAt ? formatWhen(inForce.changedAt) : null);
  const minutes = SETTING_WORDS.recoveryRoundMinutes;
  const places = SETTING_WORDS.destinations;
  // The mark beside a value says whether the value SHOWN is the built-in one.
  const builtIn = missionAnesthesiaDefaults();
  const minutesAreDefault = draft.recoveryRoundMinutes.trim() === String(builtIn.recoveryRoundMinutes);
  const field = [styles.field, { borderColor: colors.borderStrong, color: colors.text, backgroundColor: colors.background }];

  return (
    <Block title={said(settingsBlockTitle(mission.id))} testID="anesthesia-settings-block">
      {!inForce.ownRow ? (
        <Text role="reading" color="secondary" testID="anesthesia-settings-defaults">
          {said(SETTINGS_ARE_DEFAULTS)}
        </Text>
      ) : null}
      {changed ? (
        <Text role="label" color="secondary" testID="anesthesia-settings-last-changed">
          {changed}
        </Text>
      ) : null}
      <ServerLine page={page} />

      <Rule />
      <SwitchSetting
        id="dripFigure"
        words={SETTING_WORDS.dripFigure}
        checked={draft.dripFigure}
        isDefault={draft.dripFigure === builtIn.dripFigure}
        disabled={disabled}
        onChange={(next) => on.change({ dripFigure: next })}
      />
      <Rule />
      <SwitchSetting
        id="listLastRound"
        words={SETTING_WORDS.listLastRound}
        checked={draft.listLastRound}
        isDefault={draft.listLastRound === builtIn.listLastRound}
        disabled={disabled}
        onChange={(next) => on.change({ listLastRound: next })}
      />

      <Rule />
      <View style={styles.setting} testID="anesthesia-setting-recoveryRoundMinutes">
        <Text role="cardTitle">{said(minutes.label)}</Text>
        <Text role="reading" color="secondary">
          {said(minutes.help)}
        </Text>
        <View style={styles.control}>
          <TextInput
            value={draft.recoveryRoundMinutes}
            onChangeText={(text) => on.change({ recoveryRoundMinutes: text })}
            editable={!disabled}
            keyboardType="number-pad"
            accessibilityLabel={said(minutes.label)}
            accessibilityHint={said(minutes.help)}
            style={[field, styles.minutes]}
            testID="anesthesia-setting-minutes-input"
          />
          <Text role="label">{said(MINUTES_WORD)}</Text>
          <Text role="label" color="secondary">
            {defaultMarkShown(minutesAreDefault, minutes.defaultWords)}
          </Text>
        </View>
        {minutesAreDefault ? (
          <Text role="label" color="secondary">
            {RECOVERY_MINUTES_DRAFT_NOTE}
          </Text>
        ) : null}
      </View>

      <Rule />
      <View style={styles.setting} testID="anesthesia-setting-destinations">
        <Text role="cardTitle">{said(places.label)}</Text>
        <Text role="reading" color="secondary">
          {said(places.help)}
        </Text>
        {listIsDraft ? (
          <Text role="label" testID="anesthesia-places-draft">
            {said(DESTINATIONS_DRAFT_NOTE)}
          </Text>
        ) : null}
        <View style={[styles.list, { borderColor: colors.border }]}>
          {draft.destinations.map((place, index) => (
            <View
              key={place.key}
              style={[styles.place, index > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}
              testID={`anesthesia-place-${place.key}`}
            >
              <Text role="reading" color={place.on ? 'default' : 'secondary'} style={styles.grow}>
                {place.label}
              </Text>
              {place.builtIn ? (
                <Switch
                  value={place.on}
                  disabled={disabled}
                  onValueChange={(next) => on.togglePlace(place.key, next)}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={thumbColor(colors, place.on)}
                  ios_backgroundColor={colors.border}
                  accessibilityLabel={offerPlaceShown(place.label)}
                  testID={`anesthesia-place-${place.key}-switch`}
                />
              ) : canEdit ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onPress={() => on.removePlace(place.key)}
                  accessibilityLabel={removePlaceShown(place.label)}
                  testID={`anesthesia-place-${place.key}-remove`}
                >
                  {said(REMOVE_PLACE_BUTTON)}
                </Button>
              ) : null}
            </View>
          ))}
        </View>
        {canEdit ? (
          <View style={styles.setting}>
            <Text role="label">{said(ADD_A_PLACE)}</Text>
            <View style={styles.control}>
              <TextInput
                value={page.newPlace}
                onChangeText={on.typePlace}
                editable={!saving}
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
                onSubmitEditing={on.addPlace}
                accessibilityLabel={said(ADD_A_PLACE)}
                style={[field, styles.grow, styles.placeField]}
                testID="anesthesia-new-place"
              />
              <Button variant="outline" disabled={saving || page.newPlace.trim() === ''} onPress={on.addPlace} testID="anesthesia-add-place">
                {said(ADD_PLACE_BUTTON)}
              </Button>
            </View>
            {page.placeError ? (
              <Text role="label" color="error" accessibilityRole="alert" testID="anesthesia-place-error">
                {page.placeError}
              </Text>
            ) : null}
            {listIsDraft && !page.confirmList ? (
              <Button variant="outline" disabled={saving} onPress={on.confirmList} style={styles.start} testID="anesthesia-confirm-list">
                {said(USE_LIST_AS_IT_IS)}
              </Button>
            ) : null}
            {listIsDraft && page.confirmList ? (
              <Text role="label" color="secondary" testID="anesthesia-list-kept">
                {said(LIST_KEPT_AS_OWN)}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>

      {canEdit ? (
        <Button size="lg" loading={saving} disabled={saving || !page.canSave} onPress={on.save} testID="anesthesia-settings-save">
          {said(SAVE_SETTINGS)}
        </Button>
      ) : null}
      {save.phase === 'saving' ? (
        <Text role="label" color="secondary" accessibilityLiveRegion="polite">
          {said(SAVING_SETTINGS)}
        </Text>
      ) : null}
      {save.phase === 'saved' ? (
        <Text role="bodyStrong" accessibilityLiveRegion="polite" testID="anesthesia-settings-saved">
          {said(SETTINGS_SAVED)}
        </Text>
      ) : null}
      {save.phase === 'invalid' ? (
        <Note alert testID="anesthesia-settings-invalid">
          {save.errors.map((line) => (
            <Text key={line} role="reading">
              {said(line)}
            </Text>
          ))}
        </Note>
      ) : null}
      {save.phase === 'refused' || save.phase === 'failed' ? (
        <Note alert testID={`anesthesia-settings-${save.phase}`}>
          {save.message}
        </Note>
      ) : null}
    </Block>
  );
}

const styles = StyleSheet.create({
  setting: {
    gap: spacing.xs,
  },
  control: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.sm,
    rowGap: spacing.xs,
    marginTop: spacing.xs,
  },
  grow: {
    flex: 1,
  },
  start: {
    alignSelf: 'flex-start',
  },
  field: {
    ...typeStyles.reading,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    minHeight: 48,
  },
  minutes: {
    minWidth: 84,
    textAlign: 'center',
  },
  placeField: {
    minWidth: 160,
  },
  list: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
  },
  place: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    minHeight: 48,
  },
});
