// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// Voice Dictation bottom sheet — tab container with 3 modes.
// Guided | Hands-Free | Smart
// The body lives in VoiceDictationPanel (also shown on the settings try screen).

import React, { useState } from 'react';
import { BottomSheet } from '../../../BottomSheet';
import type { DictationResult } from './useVoiceDictation';
import { VoiceDictationPanel } from './VoiceDictationPanel';
import type { DictationChangeHandler } from './useDictationReport';

interface VoiceDictationSheetProps {
  visible: boolean;
  onClose: () => void;
  onFieldsReady: (fields: DictationResult) => void;
  onSaveDraft?: (fields: DictationResult) => void;
  /** Publish note directly without opening NoteCreationSheet */
  onPublish?: (fields: DictationResult) => void;
  /** Pre-fill fields with existing content (e.g. from a draft note) */
  initialContent?: DictationResult;
  /** Fires once the sheet has fully closed (see BottomSheet's onDismissed). */
  onDismissed?: () => void;
  /** Each change of the dictated text, for the crash-safe draft (useDictationDraftAutosave). */
  onDictationChange?: DictationChangeHandler;
  /** Hands-Free's Cancel was tapped mid-dictation, with the text so far. */
  onHandsFreeCancel?: (fields: DictationResult) => void;
  /** The text dictated so far: a tab opened after a switch starts from it. */
  currentText?: () => DictationResult | undefined;
}

export const VoiceDictationSheet: React.FC<VoiceDictationSheetProps> = ({
  visible,
  onClose,
  onFieldsReady,
  onSaveDraft,
  onPublish,
  initialContent,
  onDismissed,
  onDictationChange,
  onHandsFreeCancel,
  currentText,
}) => {
  // A new key on close starts the panel again on the Guided tab with the help closed.
  const [panelKey, setPanelKey] = useState(0);

  const handleClose = () => {
    onClose();
    setPanelKey((key) => key + 1);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={handleClose}
      title="Voice Dictation"
      snapPoint={95}
      showHandle={true}
      showCloseButton={true}
      onDismissed={onDismissed}
    >
      <VoiceDictationPanel
        key={panelKey}
        onFieldsReady={onFieldsReady}
        onSaveDraft={onSaveDraft}
        onPublish={onPublish}
        initialContent={initialContent}
        onFinished={handleClose}
        onDictationChange={onDictationChange}
        onHandsFreeCancel={onHandsFreeCancel}
        currentText={currentText}
      />
    </BottomSheet>
  );
};
