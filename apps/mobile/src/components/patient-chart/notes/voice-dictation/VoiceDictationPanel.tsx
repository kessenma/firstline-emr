// The voice dictation body: tabs (Guided | Hands-Free | Smart), the help accordion and the tab
// views. VoiceDictationSheet wraps it in a bottom sheet (patient chart); the settings try
// screen (screens/user-profile/TryDictationScreen.tsx) shows it on a stack screen.

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { CircleHelp } from 'lucide-react-native';
import { AccordionItem } from '../../../ui/Accordion';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import {
  isVoiceLLMModelDownloaded,
} from '../../../../hooks/useVoiceDictationModels';
import { FeatureFlags } from '../../../../config/featureFlags';
import { spacing, borderRadius } from '../../../../utils/theme';
import { GuidedDictationView } from './GuidedDictationView';
import { HandsFreeDictationView } from './HandsFreeDictationView';
import { SmartDictationView } from './SmartDictationView';
import type { DictationResult } from './useVoiceDictation';
import { DICTATION_PRIVACY_TIP } from './dictationPrivacy';
import type { DictationChangeHandler } from './useDictationReport';
import { appendDictatedText, hasDictatedText } from './dictationDraft';
import { typeStyles, fontForWeight } from '../../../../theme/typography';
import { useVoiceCommandWords } from '../../../../hooks/useVoiceCommandWords';
import { quotedWords } from '../../../../utils/voiceCommandWords';

type TabKey = 'guided' | 'handsfree' | 'smart';

interface Tab {
  key: TabKey;
  label: string;
  available: boolean;
}

export interface VoiceDictationPanelProps {
  onFieldsReady: (fields: DictationResult) => void;
  onSaveDraft?: (fields: DictationResult) => void;
  /** Publish note directly without opening NoteCreationSheet */
  onPublish?: (fields: DictationResult) => void;
  /** Pre-fill fields with existing content (e.g. from a draft note) */
  initialContent?: DictationResult;
  /** After a dictation was handed over (fields ready, draft saved or published). */
  onFinished?: () => void;
  /** Each change of the dictated text, for the crash-safe draft (useDictationDraftAutosave). */
  onDictationChange?: DictationChangeHandler;
  /** Hands-Free's Cancel was tapped mid-dictation, with the text so far. */
  onHandsFreeCancel?: (fields: DictationResult) => void;
  /** The text dictated so far: a tab opened after a switch starts from it. */
  currentText?: () => DictationResult | undefined;
}

export const VoiceDictationPanel: React.FC<VoiceDictationPanelProps> = ({
  onFieldsReady,
  onSaveDraft,
  onPublish,
  initialContent,
  onFinished,
  onDictationChange,
  onHandsFreeCancel,
  currentText,
}) => {
  const colors = useThemeColors();
  const [showInfo, setShowInfo] = useState(false);
  // A tab opened after a switch starts from what was dictated so far, not from scratch.
  const [tabSeed, setTabSeed] = useState<DictationResult | undefined>(undefined);
  const viewContent = hasDictatedText(tabSeed) ? tabSeed : initialContent;
  // The person's command words (Settings > Voice commands), shown in the help.
  const { words: commandWords } = useVoiceCommandWords();

  // Native STT is always available (no model download needed)
  const llmReady =
    FeatureFlags.VOICE_DICTATION_LLM && isVoiceLLMModelDownloaded();

  const tabs: Tab[] = [
    { key: 'guided', label: 'Guided', available: true },
    { key: 'handsfree', label: 'Hands-Free', available: true },
    ...(llmReady
      ? [{ key: 'smart' as TabKey, label: 'Smart', available: true }]
      : []),
  ];

  const [activeTab, setActiveTab] = useState<TabKey>('guided');

  const switchTab = (key: TabKey) => {
    if (key === activeTab) return;
    setTabSeed(currentText?.());
    setActiveTab(key);
  };

  const handleFieldsReady = (fields: DictationResult) => {
    onFieldsReady(fields);
    onFinished?.();
  };

  return (
    <View style={styles.container}>
      {/* Header row with tabs + info button */}
      <View style={styles.headerRow}>
        {/* Tabs */}
        <View
          style={[styles.tabBar, { borderColor: colors.border }]}
        >
          {tabs.map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={[
                styles.tab,
                activeTab === tab.key && {
                  backgroundColor: colors.primary,
                },
              ]}
              onPress={() => switchTab(tab.key)}
              disabled={!tab.available}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === tab.key }}
            >
              <Text
                style={[
                  styles.tabText,
                  {
                    color:
                      activeTab === tab.key ? colors.primaryForeground : colors.text,
                    opacity: tab.available ? 1 : 0.4,
                  },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Info button */}
        <TouchableOpacity
          style={styles.infoButton}
          onPress={() => setShowInfo(!showInfo)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="How dictation works"
        >
          <CircleHelp
            size={22}
            color={showInfo ? colors.primary : colors.textSecondary}
          />
        </TouchableOpacity>
      </View>

      {/* Info accordion */}
      {showInfo && (
        <View
          style={[
            styles.infoContainer,
            { backgroundColor: colors.backgroundSecondary, borderColor: colors.border },
          ]}
        >
          <AccordionItem
            title="Guided"
            headerStyle={styles.infoHeader}
            contentStyle={styles.infoContent}
          >
            <Text style={[styles.infoText, { color: colors.textSecondary }]}>
              Record each note field individually. Tap the mic next to a field
              to dictate, then review and edit. Best for post-surgery
              note-taking.
            </Text>
          </AccordionItem>
          <AccordionItem
            title="Hands-Free"
            headerStyle={styles.infoHeader}
            contentStyle={styles.infoContent}
          >
            <Text style={[styles.infoText, { color: colors.textSecondary }]}>
              Fully voice-guided flow. Tap Start once and the app walks you
              through each field with voice prompts. Best during surgery with
              gloves on. Uses your device's built-in speech recognition.
            </Text>
          </AccordionItem>
          {llmReady && (
            <AccordionItem
              title="Smart"
              headerStyle={styles.infoHeader}
              contentStyle={styles.infoContent}
            >
              <Text
                style={[styles.infoText, { color: colors.textSecondary }]}
              >
                Record everything in one go, then AI extracts and fills fields
                automatically. Requires the Smart Extraction model.
              </Text>
            </AccordionItem>
          )}
          <AccordionItem
            title="Voice Commands"
            headerStyle={styles.infoHeader}
            contentStyle={styles.infoContent}
          >
            <Text style={[styles.infoText, { color: colors.textSecondary }]}>
              While recording, say these commands:{'\n\n'}
              <Text style={[styles.infoCommand, { color: colors.text }]}>{quotedWords(commandWords.next)}</Text>
              {' '}— save current field and move to the next one{'\n\n'}
              <Text style={[styles.infoCommand, { color: colors.text }]}>{quotedWords(commandWords.back)}</Text>
              {' '}— go back to the field before and keep its text{'\n\n'}
              <Text style={[styles.infoCommand, { color: colors.text }]}>{quotedWords(commandWords.stop)}</Text>
              {' '}— pause recording on the current field (Guided){'\n\n'}
              <Text style={[styles.infoCommand, { color: colors.text }]}>{quotedWords(commandWords.redo)}</Text>
              {' '}— clear the current field and start recording again (Guided){'\n\n'}
              <Text style={[styles.infoCommand, { color: colors.text }]}>{quotedWords(commandWords.save)}</Text>
              {' '}— save all fields as a draft and exit (Guided){'\n\n'}
              Change these words in Profile › AI Model Downloads › Voice Dictation › Voice commands.
            </Text>
          </AccordionItem>
          <AccordionItem
            title="Tips"
            headerStyle={styles.infoHeader}
            contentStyle={styles.infoContent}
          >
            <Text style={[styles.infoText, { color: colors.textSecondary }]}>
              {'\u2022'} {DICTATION_PRIVACY_TIP}{'\n'}
              {'\u2022'} Medical terms (ORIF, arthroplasty, etc.) are recognized automatically{'\n'}
              {'\u2022'} Tap any field card to switch to it while recording{'\n'}
              {'\u2022'} Use the Back/Next buttons to navigate between fields{'\n'}
              {'\u2022'} You can edit text manually after dictation
            </Text>
          </AccordionItem>
        </View>
      )}

      {/* Tab content */}
      <View style={styles.tabContent}>
        {activeTab === 'guided' && (
          <GuidedDictationView
            onFieldsReady={handleFieldsReady}
            onSaveDraft={(fields) => {
              onSaveDraft?.(fields);
              onFinished?.();
            }}
            onPublish={onPublish ? (fields) => {
              onPublish(fields);
              onFinished?.();
            } : undefined}
            initialContent={viewContent}
            onDictationChange={onDictationChange}
          />
        )}
        {activeTab === 'handsfree' && (
          <HandsFreeDictationView
            onFieldsReady={handleFieldsReady}
            onSaveDraft={onSaveDraft ? (fields) => {
              onSaveDraft(fields);
              onFinished?.();
            } : undefined}
            onPublish={onPublish ? (fields) => {
              onPublish(fields);
              onFinished?.();
            } : undefined}
            onDictationChange={onDictationChange}
            onCancel={onHandsFreeCancel}
            initialContent={viewContent}
          />
        )}
        {activeTab === 'smart' && (
          // Smart returns only the new text: add it to the draft's own text.
          <SmartDictationView
            onFieldsReady={fields =>
              handleFieldsReady(viewContent ? appendDictatedText(viewContent, fields) : fields)}
          />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  tabBar: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  tabText: {
    ...typeStyles.label,
  },
  infoButton: {
    padding: 4,
  },
  infoContainer: {
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: spacing.md,
  },
  infoHeader: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  infoContent: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  infoText: {
    ...typeStyles.body,
  },
  infoCommand: {
    ...fontForWeight('sans', 700),
  },
  tabContent: {
    flex: 1,
  },
});
