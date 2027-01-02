// apps/mobile/src/screens/user-profile/VoiceCommandsScreen.tsx
// Settings > Voice commands: the words that drive dictation (Guided and Hands-Free). One row of
// pills per command: suggested words are filled, the person's own words are outlined. Edit
// shows an x on every pill (suggested ones too) and a field to add a word; each command can get
// its suggested words back, or all of them at once. A command keeps at least one word: the x of
// the last word is not offered. Words in another language can be added as a start.
// Rules and storage: utils/voiceCommandWords.ts, hooks/useVoiceCommandWords.ts.
import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { t } from '@firstline/shared/i18n';
import { useThemeColors } from '../../contexts/ThemeContext';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { useVoiceCommandWords } from '../../hooks/useVoiceCommandWords';
import { useLanguageState } from '../../i18n';
import { useBottomChromeInset } from '../../hooks/useBottomChrome';
import {
  MAX_COMMAND_WORD_LENGTH,
  MAX_WORDS_PER_COMMAND,
  STARTING_LANGUAGES,
  STARTING_LANGUAGE_NAMES,
  VOICE_COMMANDS,
  isDefaultWord,
  startingLanguageOf,
  type EditResult,
  type StartingLanguage,
  type VoiceCommand,
} from '../../utils/voiceCommandWords';
import { spacing, borderRadius } from '../../utils/theme';
import { typeStyles } from '../../theme/typography';

/** What each command does, as its row is titled. */
export function commandTitle(command: VoiceCommand): string {
  switch (command) {
    case 'next':
      return t('Move to the next field');
    case 'back':
      return t('Go back to the field before');
    case 'stop':
      return t('Pause recording');
    case 'redo':
      return t('Clear the field and start again');
    case 'save':
      return t('Save the note');
  }
}

/** Which dictation modes listen for the command. */
function commandModes(command: VoiceCommand): string {
  return command === 'next' || command === 'back' ? t('Guided and Hands-Free') : t('Guided');
}

/** Why an edit was refused, in words. */
export function refusalText(result: EditResult): string | null {
  if (result.ok) return null;
  switch (result.reason) {
    case 'empty':
      return t('Type a word first.');
    case 'tooLong':
      return t('Use {max} characters or fewer.', { max: String(MAX_COMMAND_WORD_LENGTH) });
    case 'duplicate':
      return t('That word is already here.');
    case 'full':
      return t('A command holds at most {max} words.', { max: String(MAX_WORDS_PER_COMMAND) });
    case 'otherCommand':
      return t('That word is already used for “{command}”. Remove it there first.', {
        command: commandTitle(result.other),
      });
    case 'last':
      return t('Every command keeps at least one word. Add another word first.');
    case 'missing':
      return null;
  }
}

/** The starting languages, the app's language first. */
function languagesToOffer(appLang: unknown): StartingLanguage[] {
  const own = startingLanguageOf(appLang);
  return own ? [own, ...STARTING_LANGUAGES.filter((l) => l !== own)] : STARTING_LANGUAGES;
}

export default function VoiceCommandsScreen() {
  const colors = useThemeColors();
  const { lang } = useLanguageState();
  // The floating tab bar stays on this screen: the last button must scroll clear of it.
  const bottomChrome = useBottomChromeInset();
  const { words, usesDefaults, addWord, removeWord, restoreDefaults, addLanguageWords } = useVoiceCommandWords();
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Partial<Record<VoiceCommand, string>>>({});
  // The last edit's outcome per command (its words are drawn from it when shown).
  const [outcomes, setOutcomes] = useState<Partial<Record<VoiceCommand, EditResult>>>({});
  const [languageAdded, setLanguageAdded] = useState<{ language: StartingLanguage; added: number } | null>(null);

  const setOutcome = useCallback((command: VoiceCommand, result: EditResult | null) => {
    setOutcomes((prev) => ({ ...prev, [command]: result ?? undefined }));
  }, []);

  const handleAdd = (command: VoiceCommand) => {
    const result = addWord(command, drafts[command] ?? '');
    setOutcome(command, result);
    if (result.ok) setDrafts((prev) => ({ ...prev, [command]: '' }));
  };

  const handleRemove = (command: VoiceCommand, word: string) => {
    setOutcome(command, removeWord(command, word));
  };

  const handleRestore = (command: VoiceCommand) => {
    restoreDefaults(command);
    setOutcome(command, null);
  };

  const handleRestoreAll = () => {
    Alert.alert(t('Restore all suggested words?'), t('Your own words are removed from every command.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Restore'),
        style: 'destructive',
        onPress: () => {
          restoreDefaults();
          setOutcomes({});
        },
      },
    ]);
  };

  const handleLanguage = (language: StartingLanguage) => {
    setLanguageAdded({ language, added: addLanguageWords(language) });
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['left', 'right', 'bottom']}
      testID="voice-commands-screen"
    >
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + bottomChrome }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Text style={[styles.intro, { color: colors.textSecondary }]}>
          {t('Say one of these words at the end of what you dictate. The suggested words work well with speech recognition; you can remove them, add your own and restore them.')}
        </Text>

        <View style={styles.legendRow}>
          <View style={styles.legend}>
            <View style={[styles.pill, { backgroundColor: colors.surfaceSecondary, borderColor: colors.surfaceSecondary }]}>
              <Text style={[styles.pillText, { color: colors.text }]}>{t('Suggested')}</Text>
            </View>
            <View style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
              <Text style={[styles.pillText, { color: colors.text }]}>{t('Your own')}</Text>
            </View>
          </View>
          <Button
            variant={editing ? 'primary' : 'outline'}
            size="sm"
            onPress={() => {
              setEditing((e) => !e);
              setOutcomes({});
            }}
            testID="voice-commands-edit"
          >
            {editing ? t('Done') : t('Edit')}
          </Button>
        </View>

        {VOICE_COMMANDS.map((command) => {
          const list = words[command];
          const outcome = outcomes[command];
          const message = outcome ? refusalText(outcome) : null;
          return (
            <View
              key={command}
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              testID={`voice-command-${command}`}
            >
              <View style={styles.cardHeader}>
                <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">
                  {commandTitle(command)}
                </Text>
                <Badge variant="secondary">{commandModes(command)}</Badge>
              </View>

              {list.length === 0 ? (
                <Text style={[styles.warning, { color: colors.warning }]}>
                  {t('This command is off: it has no word. Add one or restore the suggested words.')}
                </Text>
              ) : null}

              <View style={styles.pills}>
                {list.map((word) => {
                  const suggested = isDefaultWord(command, word);
                  const canRemove = editing && list.length > 1;
                  return (
                    <View
                      key={word}
                      style={[
                        styles.pill,
                        suggested
                          ? { backgroundColor: colors.surfaceSecondary, borderColor: colors.surfaceSecondary }
                          : { backgroundColor: colors.surface, borderColor: colors.primary },
                      ]}
                      accessible={!canRemove}
                      accessibilityLabel={suggested ? t('{word}, suggested', { word }) : word}
                      testID={`pill-${command}-${word}`}
                    >
                      <Text style={[styles.pillText, { color: colors.text }]}>{word}</Text>
                      {canRemove ? (
                        <TouchableOpacity
                          onPress={() => handleRemove(command, word)}
                          hitSlop={{ top: 10, bottom: 10, left: 8, right: 10 }}
                          accessibilityRole="button"
                          accessibilityLabel={t('Remove {word}', { word })}
                          testID={`remove-${command}-${word}`}
                          style={styles.pillX}
                        >
                          <X size={14} color={colors.textSecondary} />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  );
                })}
              </View>

              {editing && list.length === 1 ? (
                <Text style={[styles.hint, { color: colors.textSecondary }]}>
                  {t('Every command keeps at least one word. Add another word first.')}
                </Text>
              ) : null}

              {editing ? (
                <View style={styles.addRow}>
                  <Input
                    value={drafts[command] ?? ''}
                    onChangeText={(text) => setDrafts((prev) => ({ ...prev, [command]: text }))}
                    placeholder={t('Add your own word')}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="done"
                    onSubmitEditing={() => handleAdd(command)}
                    accessibilityLabel={t('New word for: {command}', { command: commandTitle(command) })}
                    maxLength={MAX_COMMAND_WORD_LENGTH + 10}
                    style={styles.addInput}
                    error={!!message}
                    testID={`add-input-${command}`}
                  />
                  <Button variant="secondary" size="sm" onPress={() => handleAdd(command)} testID={`add-${command}`}>
                    {t('Add')}
                  </Button>
                </View>
              ) : null}

              {message ? (
                <Text style={[styles.hint, { color: colors.error }]} accessibilityLiveRegion="polite">
                  {message}
                </Text>
              ) : null}

              {editing && !usesDefaults(command) ? (
                <Button variant="link" size="sm" onPress={() => handleRestore(command)} testID={`restore-${command}`}>
                  {t('Restore suggested words')}
                </Button>
              ) : null}
            </View>
          );
        })}

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">
            {t('Words in another language')}
          </Text>
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            {t('Adds a few common words in that language to every command. You can edit them after.')}
          </Text>
          <View style={styles.pills}>
            {languagesToOffer(lang).map((language) => (
              <Button
                key={language}
                variant="outline"
                size="sm"
                onPress={() => handleLanguage(language)}
                accessibilityLabel={t('Add words in {language}', { language: STARTING_LANGUAGE_NAMES[language] })}
                testID={`language-${language}`}
              >
                {STARTING_LANGUAGE_NAMES[language]}
              </Button>
            ))}
          </View>
          {languageAdded ? (
            <Text style={[styles.hint, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
              {languageAdded.added > 0
                ? t('Added {count} words in {language}.', {
                  count: String(languageAdded.added),
                  language: STARTING_LANGUAGE_NAMES[languageAdded.language],
                })
                : t('The words in {language} are already here.', {
                  language: STARTING_LANGUAGE_NAMES[languageAdded.language],
                })}
            </Text>
          ) : null}
        </View>

        <Button variant="destructive-quiet" onPress={handleRestoreAll} testID="restore-all">
          {t('Restore all suggested words')}
        </Button>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  intro: {
    ...typeStyles.body,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  legend: {
    flexDirection: 'row',
    gap: spacing.sm,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  cardTitle: {
    ...typeStyles.label,
    flexShrink: 1,
  },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    gap: spacing.xs,
    minHeight: 32,
  },
  pillText: {
    ...typeStyles.label,
  },
  pillX: {
    marginStart: 2,
  },
  warning: {
    ...typeStyles.caption,
  },
  hint: {
    ...typeStyles.caption,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  addInput: {
    flex: 1,
    width: undefined,
  },
});
