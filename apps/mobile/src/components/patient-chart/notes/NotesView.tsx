// apps/mobile/src/components/patient-chart/notes/NotesView.tsx
// Notes section for patient chart - matches web CombinedNotesView

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  UIManager,
  Animated,
  Alert,
} from 'react-native';
import { t } from '@firstline/shared/i18n';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import {
  FileText,
  Plus,
  Mic,
  ChevronDown,
  ChevronUp,
  NotebookPen,
} from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { useAuth } from '../../../contexts/AuthContext';
import { usePatientChart } from '../PatientChartContext';
import { useNoteFormViewModel } from './useNoteFormViewModel';
import { useNoteMutations } from '../../../hooks/useNotes';
import { usePowerSync } from '../../../hooks/powersync';
import { PATIENT_ENCOUNTERS_SQL } from '../../../hooks/usePatientEncounters';
import { dictationVisitId } from '../visits/dictationVisit';
import { NoteContentDisplay } from './NoteContentDisplay';
import { NoteCreationSheet } from './NoteCreationSheet';
import { NoteContributors } from './NoteContributors';
import { EditHistoryAccordion } from './EditHistoryAccordion';
import { DraftedNoteCard } from './DraftedNoteCard';
import { VoiceDictationSheet } from './voice-dictation/VoiceDictationSheet';
import { FeatureFlags } from '../../../config/featureFlags';
import { NOTE_TYPE_LABELS, formatDate, getNotePreview } from './noteUtils';
import type { Note } from '../../../types/notes';
import type { DictationResult } from './voice-dictation/useVoiceDictation';
import { typeStyles, tabularNums } from '../../../theme/typography';
import { Heading } from '../../ui/Heading';
import { Button } from '../../ui/Button';
import { useChartScrollHandlers } from '../chart-header/chartScroll';
import { SHADOW_COLOR } from '../../../utils/theme';

/** Room the tab title leaves for the padding and the buttons beside it. */
const TITLE_INSET = 170;

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/** Wraps a card with a pulsing border opacity animation (success color). */
const HighlightPulseWrapper: React.FC<{ style?: any; children: React.ReactNode }> = ({ style, children }) => {
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 0.3, duration: 600, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  return (
    <Animated.View style={[style, { opacity: pulseAnim.interpolate({
      inputRange: [0.3, 1],
      outputRange: [0.7, 1],
    }) }]}>
      {children}
    </Animated.View>
  );
};

export const NotesView: React.FC = () => {
  const colors = useThemeColors();
  const chartScroll = useChartScrollHandlers();
  const {
    notes,
    draftNotes,
    loadingNotes,
    notesError,
    refreshNotes,
    patientInfo,
  } = usePatientChart();

  const dashboardNotes = patientInfo?.dashboardNotes;

  const patientId = patientInfo?.id || '';
  const { handleDeleteNote, handlePublishNote } =
    useNoteFormViewModel(patientId);
  const { user } = useAuth();
  const { createNote, updateNote } = useNoteMutations();
  const { service } = usePowerSync();

  // A note dictation saves without the note form gets the form's default visit: today's open
  // visit on this phone if there is one, else none. Read right before the write, so it only
  // points at a visit row this phone has. A dictated draft keeps its own visit (edit rule).
  const visitForDictatedNote = useCallback(
    () =>
      dictationVisitId(
        () => service.query<Record<string, unknown>>(PATIENT_ENCOUNTERS_SQL, [patientId]),
        new Date(),
      ),
    [service, patientId],
  );

  const [refreshing, setRefreshing] = useState(false);
  const [selectedTab, setSelectedTab] = useState<'published' | 'drafts'>(
    'published',
  );
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(new Set());

  // Auto-expand all draft notes
  useEffect(() => {
    if (draftNotes.length > 0) {
      setExpandedNotes(prev => {
        const next = new Set(prev);
        draftNotes.forEach(note => next.add(note.id));
        return next;
      });
    }
  }, [draftNotes]);

  const [showNoteCreation, setShowNoteCreation] = useState(false);
  const [showVoiceDictation, setShowVoiceDictation] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | undefined>(undefined);
  const [focusField, setFocusField] = useState<string | undefined>();
  const [highlightNoteId, setHighlightNoteId] = useState<string | null>(null);
  const flashListRef = useRef<FlashListRef<Note>>(null);

  // When a note is highlighted, scroll to it and clear after 3s
  useEffect(() => {
    if (!highlightNoteId) return;

    const list = selectedTab === 'published' ? notes : draftNotes;
    const idx = list.findIndex(n => n.id === highlightNoteId);
    if (idx >= 0 && flashListRef.current) {
      setTimeout(() => {
        flashListRef.current?.scrollToIndex({ index: idx, animated: true });
      }, 300);
    }

    const t = setTimeout(() => setHighlightNoteId(null), 3000);
    return () => clearTimeout(t);
  }, [highlightNoteId, selectedTab, notes, draftNotes]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshNotes();
    setRefreshing(false);
  };

  const toggleExpanded = useCallback((noteId: string) => {
    setExpandedNotes(prev => {
      const next = new Set(prev);
      if (next.has(noteId)) {
        next.delete(noteId);
      } else {
        next.add(noteId);
      }
      return next;
    });
  }, []);

  const handleEdit = useCallback((note: Note) => {
    setEditingNote(note);
    setFocusField(undefined);
    setShowNoteCreation(true);
  }, []);

  const handleEditField = useCallback((note: Note, fieldName: string) => {
    setEditingNote(note);
    setFocusField(fieldName);
    setShowNoteCreation(true);
  }, []);

  const handleAddNote = useCallback(() => {
    setEditingNote(undefined);
    setFocusField(undefined);
    setShowNoteCreation(true);
  }, []);

  // Open the note form once the dictation sheet has fully gone (its onDismissed), not in the same
  // tick: two sheets moving at once left a blank form half-drawn behind the dictation sheet.
  const openFormAfterVoiceRef = useRef(false);
  const openFormTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openPendingForm = useCallback(() => {
    if (openFormTimerRef.current) {
      clearTimeout(openFormTimerRef.current);
      openFormTimerRef.current = null;
    }
    if (!openFormAfterVoiceRef.current) return;
    openFormAfterVoiceRef.current = false;
    setShowNoteCreation(true);
  }, []);
  const openFormAfterVoice = useCallback(() => {
    openFormAfterVoiceRef.current = true;
    setShowVoiceDictation(false);
    // Safety net: open anyway if the sheet never reports that it has gone.
    if (openFormTimerRef.current) clearTimeout(openFormTimerRef.current);
    openFormTimerRef.current = setTimeout(openPendingForm, 900);
  }, [openPendingForm]);
  useEffect(() => () => {
    if (openFormTimerRef.current) clearTimeout(openFormTimerRef.current);
  }, []);

  const handleVoiceDictationResult = useCallback((fields: DictationResult) => {
    // Open the note creation sheet pre-filled with dictation results
    setEditingNote(undefined);
    setFocusField(undefined);
    pendingDictationRef.current = fields;
    openFormAfterVoice();
  }, [openFormAfterVoice]);

  const alertNotSaved = useCallback(() => {
    Alert.alert(
      t('Note not saved'),
      t('The dictated note could not be saved. Your text is kept in the note form so you can try again.'),
    );
  }, []);

  const handleVoiceSaveDraft = useCallback(async (fields: DictationResult) => {
    if (!patientId || !user?.email) {
      alertNotSaved();
      handleVoiceDictationResult(fields);
      return;
    }
    const authorName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email;
    const authorId = user._id || user.id || '';
    try {
      const content = {
        attendingPhysician: authorName,
        procedureName: fields.procedureName || '',
        diagnosis: fields.diagnosis || '',
        cptCodes: [],
        icd10Codes: [],
        notes: fields.notes || '',
        plan: fields.plan || '',
      };
      const noteId = await createNote({
        patientId,
        noteType: 'procedure',
        content,
        authorId,
        authorName,
        email: user.email,
        draft: true,
        encounterId: await visitForDictatedNote(),
      });
      setShowVoiceDictation(false);
      if (noteId) {
        setSelectedTab('drafts');
        setHighlightNoteId(noteId);
      }
    } catch (err) {
      console.error('[NotesView] voice save draft failed:', err);
      alertNotSaved();
      handleVoiceDictationResult(fields);
    }
  }, [patientId, user, createNote, visitForDictatedNote, alertNotSaved, handleVoiceDictationResult]);

  // Direct publish from voice dictation (no NoteCreationSheet intermediate step)
  const handleVoicePublish = useCallback(async (fields: DictationResult) => {
    if (!patientId || !user?.email) {
      alertNotSaved();
      handleVoiceDictationResult(fields);
      return;
    }
    const authorName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email;
    const authorId = user._id || user.id || '';
    try {
      const content = {
        attendingPhysician: authorName,
        procedureName: fields.procedureName || '',
        diagnosis: fields.diagnosis || '',
        cptCodes: [],
        icd10Codes: [],
        notes: fields.notes || '',
        plan: fields.plan || '',
      };
      const noteId = await createNote({
        patientId,
        noteType: 'procedure',
        content,
        authorId,
        authorName,
        email: user.email,
        draft: false,
        encounterId: await visitForDictatedNote(),
      });
      setShowVoiceDictation(false);
      setSelectedTab('published');
      if (noteId) setHighlightNoteId(noteId);
    } catch (err) {
      console.error('[NotesView] voice publish failed:', err);
      alertNotSaved();
      handleVoiceDictationResult(fields);
    }
  }, [patientId, user, createNote, visitForDictatedNote, alertNotSaved, handleVoiceDictationResult]);

  // Direct publish from voice dictation when editing an existing draft — publish the draft
  const handleDraftVoicePublish = useCallback(async (fields: DictationResult) => {
    const draft = voiceDictateNoteRef.current;
    if (!draft) {
      await handleVoicePublish(fields);
      return;
    }
    const existing = (draft.content ?? {}) as Record<string, any>;
    const mergedContent = { ...existing };
    for (const key of ['procedureName', 'diagnosis', 'notes', 'plan'] as const) {
      const prev = (existing[key] || '').trim();
      const next = (fields[key] || '').trim();
      if (prev && next) mergedContent[key] = `${prev} ${next}`;
      else if (next) mergedContent[key] = next;
    }
    try {
      const authorId = user?._id || user?.id || '';
      const authorName = user ? (`${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email || '') : '';
      await updateNote(draft.id, {
        content: mergedContent as any,
        draft: false,
        editorId: authorId,
        editorName: authorName,
      });
      setShowVoiceDictation(false);
      setSelectedTab('published');
      setHighlightNoteId(draft.id);
    } catch (err) {
      console.error('[NotesView] voice draft publish failed:', err);
    }
    voiceDictateNoteRef.current = null;
  }, [handleVoicePublish, user, updateNote]);

  const pendingDictationRef = useRef<DictationResult | null>(null);
  const voiceDictateNoteRef = useRef<Note | null>(null);

  // Open voice dictation for an existing draft note
  const handleVoiceDictateForDraft = useCallback((note: Note) => {
    voiceDictateNoteRef.current = note;
    setShowVoiceDictation(true);
  }, []);

  // "Fill Note" from voice dictation when editing an existing draft — merge into draft & open editor
  const handleDraftVoiceFillNote = useCallback((fields: DictationResult) => {
    const draft = voiceDictateNoteRef.current;
    if (!draft) {
      // No draft context — fall back to new note flow
      handleVoiceDictationResult(fields);
      return;
    }
    // Merge: append dictated text to existing content
    const existing = (draft.content ?? {}) as Record<string, any>;
    const merged: DictationResult = {};
    for (const key of ['procedureName', 'diagnosis', 'notes', 'plan'] as const) {
      const prev = (existing[key] || '').trim();
      const next = (fields[key] || '').trim();
      if (prev && next) merged[key] = `${prev} ${next}`;
      else if (next) merged[key] = next;
      else if (prev) merged[key] = prev;
    }
    // Open NoteCreationSheet with the draft + merged dictation
    setEditingNote(draft);
    setFocusField(undefined);
    pendingDictationRef.current = merged;
    voiceDictateNoteRef.current = null;
    openFormAfterVoice();
  }, [handleVoiceDictationResult, openFormAfterVoice]);

  // "Save Draft" from voice dictation when editing an existing draft — update directly
  const handleDraftVoiceSaveDraft = useCallback(async (fields: DictationResult) => {
    const draft = voiceDictateNoteRef.current;
    if (!draft) {
      // No draft context — fall back to new draft flow
      await handleVoiceSaveDraft(fields);
      return;
    }
    const existing = (draft.content ?? {}) as Record<string, any>;
    const mergedContent = { ...existing };
    for (const key of ['procedureName', 'diagnosis', 'notes', 'plan'] as const) {
      const prev = (existing[key] || '').trim();
      const next = (fields[key] || '').trim();
      if (prev && next) mergedContent[key] = `${prev} ${next}`;
      else if (next) mergedContent[key] = next;
    }
    try {
      const authorId = user?._id || user?.id || '';
      const authorName = user ? (`${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email || '') : '';
      await updateNote(draft.id, {
        content: mergedContent as any,
        editorId: authorId,
        editorName: authorName,
      });
      setShowVoiceDictation(false);
      setHighlightNoteId(draft.id);
    } catch (err) {
      console.error('[NotesView] voice update draft failed:', err);
    }
    voiceDictateNoteRef.current = null;
  }, [handleVoiceSaveDraft, user, updateNote]);

  const renderNote = ({ item }: { item: Note }) => {
    const isExpanded = expandedNotes.has(item.id);
    const isHighlighted = item.id === highlightNoteId;

    // Draft notes use dedicated DraftedNoteCard
    if (item.draft) {
      const card = (
        <DraftedNoteCard
          note={item}
          isExpanded={isExpanded}
          isHighlighted={isHighlighted}
          onToggleExpand={toggleExpanded}
          onEdit={handleEdit}
          onEditField={handleEditField}
          onPublish={handlePublishNote}
          onDelete={handleDeleteNote}
          onVoiceDictate={handleVoiceDictateForDraft}
        />
      );
      return isHighlighted ? <HighlightPulseWrapper>{card}</HighlightPulseWrapper> : card;
    }

    // Published notes — read-only with contributors
    const typeLabel = NOTE_TYPE_LABELS[item.noteType] || item.noteType;
    const CardWrapper = isHighlighted ? HighlightPulseWrapper : View;

    return (
      <CardWrapper
        style={[
          styles.noteCard,
          { backgroundColor: colors.surface },
          isHighlighted && { borderWidth: 2, borderColor: colors.success },
        ]}
      >
        {/* Header */}
        <TouchableOpacity
          style={styles.noteHeader}
          onPress={() => toggleExpanded(item.id)}
          activeOpacity={0.7}
        >
          <View style={styles.noteHeaderLeft}>
            <FileText size={18} color={colors.primary} />
            <Text style={[styles.noteType, { color: colors.text }]}>
              {typeLabel}
            </Text>
          </View>
          <View style={styles.noteHeaderRight}>
            {isExpanded ? (
              <ChevronUp size={18} color={colors.textSecondary} />
            ) : (
              <ChevronDown size={18} color={colors.textSecondary} />
            )}
          </View>
        </TouchableOpacity>

        {/* Preview (collapsed) */}
        {!isExpanded && (
          <Text
            style={[styles.notePreview, { color: colors.textSecondary }]}
            numberOfLines={2}
          >
            {getNotePreview(item)}
          </Text>
        )}

        {/* Full content (expanded) — read-only for published */}
        {isExpanded && <NoteContentDisplay note={item} />}

        {/* Footer */}
        <View style={[styles.noteFooter, { borderTopColor: colors.border }]}>
          <Text style={[styles.noteDate, { color: colors.textSecondary }]}>
            {formatDate(item.date || item.createdAt)}
          </Text>
          {item.authorName && (
            <Text style={[styles.noteAuthor, { color: colors.textSecondary }]}>
              by {item.authorName}
            </Text>
          )}
        </View>

        {/* Contributors */}
        <NoteContributors noteId={item.id} />

        {/* Edit History accordion */}
        <EditHistoryAccordion noteId={item.id} />
      </CardWrapper>
    );
  };

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <FileText size={64} color={colors.textTertiary} />
      <Text style={[styles.emptyTitle, { color: colors.textSecondary }]}>
        {selectedTab === 'published' ? 'No published notes' : 'No draft notes'}
      </Text>
      <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
        {selectedTab === 'published'
          ? 'Tap "Add Note" to create a clinical note'
          : 'Save notes as drafts to review them later'}
      </Text>
    </View>
  );

  if (notesError) {
    return (
      <View
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: colors.error }]}>
            {notesError}
          </Text>
          <Button onPress={() => {}}>Retry</Button>
        </View>
      </View>
    );
  }

  const displayNotes = selectedTab === 'published' ? notes : draftNotes;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={styles.header}>
        <Heading level={2} horizontalInset={TITLE_INSET} style={styles.title}>
          Clinical Notes
        </Heading>
        <View style={styles.headerActions}>
          {FeatureFlags.VOICE_DICTATION && (
            <Button
              size="icon"
              icon={Mic}
              onPress={() => setShowVoiceDictation(true)}
              accessibilityLabel="Dictate a note"
            />
          )}
          <Button leftIcon={Plus} onPress={handleAddNote}>
            Add Note
          </Button>
        </View>
      </View>

      {/* Tab Selector */}
      <View style={styles.tabSelector}>
        <TouchableOpacity
          style={[
            styles.tabButton,
            {
              backgroundColor:
                selectedTab === 'published'
                  ? colors.primary
                  : colors.surfaceSecondary,
            },
          ]}
          onPress={() => setSelectedTab('published')}
        >
          <Text
            style={[
              styles.tabButtonText,
              {
                color:
                  selectedTab === 'published'
                    ? colors.primaryForeground
                    : colors.textSecondary,
              },
            ]}
          >
            Published ({notes.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.tabButton,
            {
              backgroundColor:
                selectedTab === 'drafts'
                  ? colors.primary
                  : colors.surfaceSecondary,
            },
          ]}
          onPress={() => setSelectedTab('drafts')}
        >
          <Text
            style={[
              styles.tabButtonText,
              {
                color:
                  selectedTab === 'drafts'
                    ? colors.primaryForeground
                    : colors.textSecondary,
              },
            ]}
          >
            Drafts ({draftNotes.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Triage Dashboard Notes (read-only) */}
      {dashboardNotes?.trim() ? (
        <View style={[styles.triageCard, { backgroundColor: colors.surface }]}>
          <View style={styles.triageHeader}>
            <NotebookPen size={16} color={colors.warning} />
            <Text style={[styles.triageLabel, { color: colors.warning }]}>
              Triage Notes
            </Text>
          </View>
          <Text style={[styles.triageText, { color: colors.text }]}>
            {dashboardNotes}
          </Text>
        </View>
      ) : null}

      {/* Notes List */}
      {loadingNotes ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
            Loading notes...
          </Text>
        </View>
      ) : (
        <FlashList
          {...chartScroll}
          ref={flashListRef}
          data={displayNotes}
          extraData={highlightNoteId}
          keyExtractor={item => item.id}
          renderItem={renderNote}
          ListEmptyComponent={renderEmptyState}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
        />
      )}

      {/* Note Creation Sheet: stays mounted and is opened with `visible`. Mounting it already
          visible races the modal's own registration (see BottomSheet's `visible` docs): the
          sheet opened half-drawn or closed again at once. */}
      <NoteCreationSheet
          visible={showNoteCreation}
          onClose={(savedDraftId?: string) => {
            setShowNoteCreation(false);
            setEditingNote(undefined);
            setFocusField(undefined);
            pendingDictationRef.current = null;
            if (savedDraftId) {
              setSelectedTab('drafts');
              setHighlightNoteId(savedDraftId);
            }
          }}
          patientId={patientId}
          editNote={editingNote}
          focusField={focusField}
          initialDictationResult={pendingDictationRef.current ?? undefined}
        />

      {/* Voice Dictation Sheet: stays mounted too (same reason) */}
      {FeatureFlags.VOICE_DICTATION && (
        <VoiceDictationSheet
          visible={showVoiceDictation}
          onClose={() => {
            setShowVoiceDictation(false);
            if (!openFormAfterVoiceRef.current) voiceDictateNoteRef.current = null;
          }}
          onDismissed={openPendingForm}
          onFieldsReady={voiceDictateNoteRef.current ? handleDraftVoiceFillNote : handleVoiceDictationResult}
          onSaveDraft={voiceDictateNoteRef.current ? handleDraftVoiceSaveDraft : handleVoiceSaveDraft}
          onPublish={voiceDictateNoteRef.current ? handleDraftVoicePublish : handleVoicePublish}
          initialContent={voiceDictateNoteRef.current ? (() => {
            const c = (voiceDictateNoteRef.current!.content ?? {}) as Record<string, any>;
            const result: DictationResult = {};
            if (c.procedureName) result.procedureName = c.procedureName;
            if (c.diagnosis) result.diagnosis = c.diagnosis;
            if (c.notes) result.notes = c.notes;
            if (c.plan) result.plan = c.plan;
            return result;
          })() : undefined}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    paddingBottom: 12,
  },
  title: {
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tabSelector: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  tabButtonText: {
    ...typeStyles.bodyStrong,
  },
  listContent: {
    padding: 16,
    paddingTop: 8,
  },
  noteCard: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: SHADOW_COLOR,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  noteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  noteHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noteHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noteType: {
    ...typeStyles.cardTitle,
  },
  notePreview: {
    ...typeStyles.body,
    marginBottom: 8,
  },
  noteFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    marginTop: 8,
    marginBottom: 8,
  },
  noteDate: {
    ...typeStyles.caption,
    ...tabularNums,
  },
  noteAuthor: {
    ...typeStyles.caption,
    fontStyle: 'italic',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
    paddingHorizontal: 40,
  },
  emptyTitle: {
    ...typeStyles.sectionTitle,
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtitle: {
    ...typeStyles.body,
    textAlign: 'center',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  loadingText: {
    ...typeStyles.body,
    marginTop: 16,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  errorText: {
    ...typeStyles.reading,
    textAlign: 'center',
    marginBottom: 16,
  },
  triageCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 12,
    padding: 14,
    shadowColor: SHADOW_COLOR,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  triageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  triageLabel: {
    ...typeStyles.label,
    letterSpacing: 0.3,
  },
  triageText: {
    ...typeStyles.body,
  },
});
