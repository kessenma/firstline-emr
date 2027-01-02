// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// Voice Dictation bottom sheet — tab container.
// Guided | Hands-Free give the transcript only. Smart (only when the note model "Note sorting" is
// on the phone and usable; board voice-tinyasr Q13) sorts one dictation into the note's fields on
// the phone, for the clinician to check. Proofreading stays off.

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { CircleHelp } from 'lucide-react-native';
import { BottomSheet } from '../../../BottomSheet';
import { Button } from '../../../ui/Button';
import { AccordionItem } from '../../../ui/Accordion';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, borderRadius } from '../../../../utils/theme';
import { GuidedDictationView } from './GuidedDictationView';
import { HandsFreeDictationView } from './HandsFreeDictationView';
import { SmartDictationView } from './SmartDictationView';
import { useNoteModel } from '../../../../hooks/useNoteModel';
import { SMART_TEXT } from '../../../../utils/onDeviceLlm/noteModelText';
import type { DictationResult } from './useVoiceDictation';
import { dictationPrivacyTip } from './dictationPrivacy';
import { useDictationEngineId } from './useSpeechToTextEngine';
import { useSpeechPack } from '../../../../hooks/useSpeechPack';
import { TinyAsrCreditLine } from '../../../speech/TinyAsrCreditLine';
import { missingPackNote } from '../../../../utils/speech/speechPackFiles';
import { SPEECH_SECTION } from '../../../../utils/speech/speechSectionText';
import { typeStyles, fontForWeight } from '../../../../theme/typography';

/**
 * Model downloads, opened from the missing-pack note. Required lazily: that sheet renders the
 * Voice Dictation section, which renders this sheet.
 */
const ModelDownloadsSheetLazy: React.FC<{ visible: boolean; onClose: () => void }> = (props) => {
  const { ModelDownloadsSheet } = require('../../../../screens/user-profile/components/ModelDownloadsSheet');
  return <ModelDownloadsSheet {...props} />;
};

type TabKey = 'guided' | 'handsfree' | 'smart';

interface Tab {
  key: TabKey;
  label: string;
  available: boolean;
}

interface VoiceDictationSheetProps {
  visible: boolean;
  onClose: () => void;
  onFieldsReady: (fields: DictationResult) => void;
  onSaveDraft?: (fields: DictationResult) => void;
  /** Publish note directly without opening NoteCreationSheet */
  onPublish?: (fields: DictationResult) => void;
  /** Pre-fill fields with existing content (e.g. from a draft note) */
  initialContent?: DictationResult;
  /**
   * What the missing-pack note's button does. Default: close this sheet and open Model
   * downloads. Inside Model downloads itself (the Try It Out test) it only closes this sheet.
   */
  onOpenModelDownloads?: () => void;
}

export const VoiceDictationSheet: React.FC<VoiceDictationSheetProps> = ({
  visible,
  onClose,
  onFieldsReady,
  onSaveDraft,
  onPublish,
  initialContent,
  onOpenModelDownloads,
}) => {
  const colors = useThemeColors();
  const [showInfo, setShowInfo] = useState(false);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const engine = useDictationEngineId();
  const speech = useSpeechPack();
  const needsPack =
    engine === 'tinyasr' &&
    !!speech.pack &&
    speech.state.status !== 'ready' &&
    speech.state.status !== 'unknown';

  const noteModel = useNoteModel();
  const smartReady = !!noteModel.advice?.usable;

  const tabs: Tab[] = [
    { key: 'guided', label: 'Guided', available: true },
    { key: 'handsfree', label: 'Hands-Free', available: true },
    ...(smartReady ? [{ key: 'smart' as TabKey, label: SMART_TEXT.tab, available: true }] : []),
  ];

  const [activeTab, setActiveTab] = useState<TabKey>('guided');

  // Reset to guided tab when not visible
  const handleClose = () => {
    onClose();
    setActiveTab('guided');
    setShowInfo(false);
  };

  const handleFieldsReady = (fields: DictationResult) => {
    onFieldsReady(fields);
    handleClose();
  };

  const openDownloads = () => {
    handleClose();
    if (onOpenModelDownloads) onOpenModelDownloads();
    else setDownloadsOpen(true);
  };

  return (
    <>
    <BottomSheet
      visible={visible}
      onClose={handleClose}
      title="Voice Dictation"
      snapPoint={95}
      showHandle={true}
      showCloseButton={true}
    >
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
                onPress={() => setActiveTab(tab.key)}
                disabled={!tab.available}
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
          >
            <CircleHelp
              size={22}
              color={showInfo ? colors.primary : colors.textSecondary}
            />
          </TouchableOpacity>
        </View>

        <Text style={[styles.englishOnly, { color: colors.textSecondary }]}>
          {SPEECH_SECTION.englishOnly}
        </Text>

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
                gloves on. Uses the phone's speech recognition.
              </Text>
            </AccordionItem>
            {smartReady && (
              <AccordionItem
                title={SMART_TEXT.infoTitle}
                headerStyle={styles.infoHeader}
                contentStyle={styles.infoContent}
              >
                <Text style={[styles.infoText, { color: colors.textSecondary }]}>{SMART_TEXT.info}</Text>
              </AccordionItem>
            )}
            <AccordionItem
              title="Voice Commands"
              headerStyle={styles.infoHeader}
              contentStyle={styles.infoContent}
            >
              <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                While recording, say these commands:{'\n\n'}
                <Text style={[styles.infoCommand, { color: colors.text }]}>"next" "done" "continue"</Text>
                {' '}— save current field and move to the next one{'\n\n'}
                <Text style={[styles.infoCommand, { color: colors.text }]}>"stop" "cancel"</Text>
                {' '}— pause recording on the current field{'\n\n'}
                <Text style={[styles.infoCommand, { color: colors.text }]}>"redo" "restart" "start over"</Text>
                {' '}— clear the current field and start recording again{'\n\n'}
                <Text style={[styles.infoCommand, { color: colors.text }]}>"save draft" "save note"</Text>
                {' '}— save all fields as a draft and exit
              </Text>
            </AccordionItem>
            <AccordionItem
              title="Tips"
              headerStyle={styles.infoHeader}
              contentStyle={styles.infoContent}
            >
              <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                {'\u2022'} {dictationPrivacyTip(engine)}{'\n'}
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
          {needsPack && speech.pack ? (
            <View style={styles.packNote}>
              <Text style={[styles.packNoteText, { color: colors.text }]}>
                {speech.isBusy
                  ? `${SPEECH_SECTION.packName(speech.pack.label)}: ${SPEECH_SECTION.downloading} ${Math.round(speech.state.progress * 100)}%`
                  : missingPackNote(speech.pack, speech.state.vadReady)}
              </Text>
              <Button variant="primary" onPress={openDownloads}>
                {SPEECH_SECTION.openDownloads}
              </Button>
            </View>
          ) : null}
          {!needsPack && activeTab === 'guided' && (
            <GuidedDictationView
              onFieldsReady={handleFieldsReady}
              onSaveDraft={(fields) => {
                onSaveDraft?.(fields);
                handleClose();
              }}
              onPublish={onPublish ? (fields) => {
                onPublish(fields);
                handleClose();
              } : undefined}
              initialContent={initialContent}
            />
          )}
          {!needsPack && activeTab === 'handsfree' && (
            <HandsFreeDictationView onFieldsReady={handleFieldsReady} />
          )}
          {!needsPack && activeTab === 'smart' && smartReady && noteModel.advice && (
            <SmartDictationView
              onFieldsReady={handleFieldsReady}
              autoLoad={noteModel.advice.autoLoad}
              stoppedOnce={noteModel.advice.stops === 1}
            />
          )}
        </View>
        {engine === 'tinyasr' && <TinyAsrCreditLine centered />}
      </View>
    </BottomSheet>
    {!onOpenModelDownloads && (
      <ModelDownloadsSheetLazy visible={downloadsOpen} onClose={() => setDownloadsOpen(false)} />
    )}
    </>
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
  englishOnly: {
    ...typeStyles.caption,
    marginBottom: spacing.sm,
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
  packNote: {
    paddingVertical: spacing.lg,
    gap: spacing.md,
    alignItems: 'center',
  },
  packNoteText: {
    ...typeStyles.body,
    textAlign: 'center',
  },
});
