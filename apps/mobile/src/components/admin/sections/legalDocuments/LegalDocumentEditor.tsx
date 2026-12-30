// apps/mobile/src/components/admin/sections/legalDocuments/LegalDocumentEditor.tsx
//
// One legal document's draft on the phone (admin parity M6d): a full-screen sheet (D13) with
// three tabs instead of the web's side-by-side columns. Edit: the text (markdown), the
// formatting help, the patient checkboxes, "a native speaker checked this translation", Save
// draft and Publish. Preview: the document as readers get it (the shared renderLegalDraft()).
// Versions: what was published, each readable. Same routes and rules as the web.
//
// Publishing changes what every reader sees, and a staff document can ask every staff member
// to agree again at their next sign-in, so Publish opens a confirm with those choices first.
// Every dialog is drawn inside this sheet: iOS shows no second Modal beside an open pageSheet.

import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronUp, Eye, X } from 'lucide-react-native';
import {
  BASE_LANGUAGE,
  LANGUAGE_TAGS,
  LEGAL_DOCUMENT_LABELS,
  PLACEHOLDERS,
  RTL_LANGUAGES,
  type LegalDocumentKind,
  type PatientLanguage,
} from '@firstline/shared/org';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { FormLayout } from '../../../form/FormLayout';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import { PartTabs } from '../../shared/PartTabs';
import {
  LEGAL_DISCLAIMER,
  canPublish,
  draftStatusLine,
  isStaffDocument,
  isValidDate,
  shortDate,
  todayDate,
  versionLine,
} from '../../../../utils/admin/legalDocuments';
import type { LegalVersionText } from '../../../../utils/admin/legalDocumentsApi';
import { useLegalDocumentEditorViewModel } from '../../../../viewModels/admin/useLegalDocumentsViewModel';
import { CheckboxEditor } from './CheckboxEditor';
import { LegalPreview } from './LegalPreview';

export interface OpenDocument {
  kind: LegalDocumentKind;
  language: PatientLanguage;
}

interface Props {
  open: OpenDocument | null;
  onClose: () => void;
  /** The list's states changed (a save, a publish): reload it. */
  onChanged: () => void;
  demo: boolean;
}

export function LegalDocumentEditor({ open, onClose, onChanged, demo }: Props) {
  return (
    <Modal visible={!!open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider>
        {open ? (
          <EditorBody
            key={`${open.kind}-${open.language}`}
            kind={open.kind}
            language={open.language}
            onClose={onClose}
            onChanged={onChanged}
            demo={demo}
          />
        ) : null}
      </SafeAreaProvider>
    </Modal>
  );
}

type Tab = 'edit' | 'preview' | 'versions';
const TABS: readonly { value: Tab; label: string }[] = [
  { value: 'edit', label: 'Edit' },
  { value: 'preview', label: 'Preview' },
  { value: 'versions', label: 'Versions' },
];

function EditorBody({
  kind,
  language,
  onClose,
  onChanged,
  demo,
}: OpenDocument & { onClose: () => void; onChanged: () => void; demo: boolean }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const vm = useLegalDocumentEditorViewModel(kind, language, onChanged);
  const [tab, setTab] = useState<Tab>('edit');
  const [publishOpen, setPublishOpen] = useState(false);
  const [confirmBoilerplate, setConfirmBoilerplate] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [viewing, setViewing] = useState<LegalVersionText | null>(null);
  const rtl = RTL_LANGUAGES.includes(language);
  const isTranslation = language !== BASE_LANGUAGE;
  const busy = vm.saving || vm.publishing || vm.loadingBoilerplate || vm.checking;
  const locked = demo || busy;

  const close = () => (vm.dirty ? setConfirmLeave(true) : onClose());

  const header = (
    <View style={styles.header}>
      <View style={styles.flex}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
          {LEGAL_DOCUMENT_LABELS[kind]}
        </Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>{language}</Text>
      </View>
      <TouchableOpacity onPress={close} accessibilityRole="button" accessibilityLabel="Close" testID="legal-editor-close">
        <X size={24} color={colors.text} />
      </TouchableOpacity>
    </View>
  );

  if (vm.loading || vm.error || !vm.detail) {
    return (
      <View style={[styles.sheet, { backgroundColor: colors.background }]}>
        {header}
        <View style={styles.center}>
          {vm.loading ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <>
              <Text style={[styles.body, { color: colors.text }]} accessibilityRole="alert">
                {vm.error ?? 'Not found'}
              </Text>
              <Button variant="outline" onPress={() => void vm.reload()}>
                Try again
              </Button>
            </>
          )}
        </View>
      </View>
    );
  }

  const d = vm.detail;
  const publishable = canPublish({ markdown: vm.markdown, language, basePublished: d.basePublished });
  const status = draftStatusLine(vm.dirty, d);

  const footer =
    tab === 'edit' ? (
      <View style={styles.footer}>
        {status ? <Text style={[styles.caption, { color: colors.textSecondary }]}>{status}</Text> : null}
        <View style={styles.footerButtons}>
          <Button
            variant="outline"
            style={styles.flex}
            onPress={() => void vm.save(false)}
            loading={vm.saving}
            disabled={locked || !vm.dirty}
            testID="legal-save-draft"
          >
            Save draft
          </Button>
          <Button
            variant="primary"
            style={styles.flex}
            onPress={() => setPublishOpen(true)}
            disabled={locked || !publishable}
            testID="legal-publish"
          >
            Publish…
          </Button>
        </View>
      </View>
    ) : null;

  return (
    <View style={[styles.sheet, { backgroundColor: colors.background }]} testID="legal-editor">
      {header}
      <FormLayout
        header={<PartTabs parts={TABS} value={tab} onChange={t => setTab(t)} />}
        contentContainerStyle={styles.content}
        bottomInset={insets.bottom}
        footer={footer}
        testID="legal-editor-body"
      >
        {demo ? (
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            {`${DEMO_BLOCKED_MESSAGE}: the documents are shown, not changed.`}
          </Text>
        ) : null}

        {vm.notice ? (
          <Text
            style={[styles.caption, { color: vm.notice.kind === 'error' ? colors.errorText : colors.textSecondary }]}
            accessibilityRole={vm.notice.kind === 'error' ? 'alert' : undefined}
            accessibilityLiveRegion="polite"
            testID="legal-notice"
          >
            {vm.notice.text}
          </Text>
        ) : null}

        {vm.problems.length > 0 ? (
          <View style={[styles.box, { borderColor: colors.error, backgroundColor: colors.error + '12' }]} testID="legal-problems">
            {vm.problems.map(p => (
              <Text key={p} style={[styles.caption, { color: colors.text }]}>
                {`• ${p}`}
              </Text>
            ))}
          </View>
        ) : null}

        {tab === 'edit' ? (
          <>
            <Disclaimer />
            {isTranslation && !d.basePublished ? (
              <Text style={[styles.caption, styles.box, { color: colors.text, borderColor: colors.border }]}>
                Publish the English version first. Translations are published after it.
              </Text>
            ) : null}

            {vm.markdown.trim() === '' ? (
              <View style={[styles.box, { borderColor: colors.border }]}>
                <Text style={[styles.body, { color: colors.text }]}>
                  This document is empty. Until you publish one, readers see the built-in boilerplate with your
                  organization’s details filled in.
                </Text>
                <Button
                  variant="primary"
                  onPress={() => void vm.startFromBoilerplate()}
                  loading={vm.loadingBoilerplate}
                  disabled={locked}
                  testID="legal-start-boilerplate"
                >
                  Start from boilerplate
                </Button>
              </View>
            ) : null}

            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.text }]}>Text</Text>
              {vm.markdown.trim() !== '' ? (
                <Button variant="ghost" size="sm" onPress={() => setConfirmBoilerplate(true)} disabled={locked}>
                  Replace with boilerplate
                </Button>
              ) : null}
            </View>
            <TextInput
              value={vm.markdown}
              onChangeText={vm.setMarkdown}
              editable={!locked}
              multiline
              scrollEnabled={false}
              autoCorrect={false}
              accessibilityLabel="Document text"
              accessibilityLanguage={LANGUAGE_TAGS[language]}
              testID="legal-markdown"
              style={[
                styles.markdown,
                { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface },
                rtl && styles.rtlText,
              ]}
            />

            <Pressable
              onPress={() => setHelpOpen(o => !o)}
              accessibilityRole="button"
              accessibilityState={{ expanded: helpOpen }}
              style={styles.helpToggle}
            >
              <Text style={[styles.caption, { color: colors.textSecondary }]}>Formatting and placeholders</Text>
              {helpOpen ? (
                <ChevronUp size={16} color={colors.textSecondary} />
              ) : (
                <ChevronDown size={16} color={colors.textSecondary} />
              )}
            </Pressable>
            {helpOpen ? (
              <View style={styles.help}>
                {[
                  '# Title on the first line, ## Heading for each section.',
                  'Leave a blank line between paragraphs.',
                  '- item for a list, - **Label:** text for a labeled list.',
                  'Anything else (links, tables) shows as plain text.',
                  `Placeholders, filled in from Organization Profile when you publish: ${PLACEHOLDERS.map(p => `{{${p}}}`).join(' ')}`,
                ].map(line => (
                  <Text key={line} style={[styles.caption, { color: colors.textSecondary }]}>
                    {`• ${line}`}
                  </Text>
                ))}
              </View>
            ) : null}

            {kind === 'patient_agreement' ? (
              <CheckboxEditor value={vm.checkboxes} onChange={vm.setCheckboxes} rtl={rtl} locked={locked} />
            ) : null}

            {isTranslation ? (
              <Pressable
                onPress={() => void vm.setTranslationChecked(!d.translationChecked)}
                disabled={locked}
                accessibilityRole="checkbox"
                accessibilityLabel="A native speaker checked this translation."
                accessibilityState={{ checked: d.translationChecked, disabled: locked }}
                testID="legal-translation-checked"
                style={[styles.box, styles.checkRow, { borderColor: colors.border }]}
              >
                <View
                  style={[
                    styles.tick,
                    { borderColor: d.translationChecked ? colors.primary : colors.borderStrong },
                    d.translationChecked && { backgroundColor: colors.primary },
                  ]}
                >
                  {d.translationChecked ? <Check size={12} color={colors.primaryForeground} /> : null}
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.body, { color: colors.text }]}>A native speaker checked this translation.</Text>
                  <Text style={[styles.caption, { color: colors.textSecondary }]}>
                    {d.translationChecked && d.translationCheckedAt
                      ? `Marked ${shortDate(d.translationCheckedAt)}${d.translationCheckedBy ? ` by ${d.translationCheckedBy}` : ''}.`
                      : 'The boilerplate translations were generated and haven’t been checked. Patients agree to this text.'}
                  </Text>
                </View>
              </Pressable>
            ) : null}
          </>
        ) : null}

        {tab === 'preview' ? (
          <>
            <LegalPreview
              document={vm.preview.content}
              checkboxes={kind === 'patient_agreement' ? vm.preview.checkboxes : []}
              rtl={rtl}
              testID="legal-preview"
            />
            {vm.preview.missing.length > 0 ? (
              <Text style={[styles.caption, { color: colors.warningText }]}>
                Some placeholders have no value yet. Fill them in under Organization Profile before publishing.
              </Text>
            ) : null}
            {vm.preview.unknown.length > 0 ? (
              <Text style={[styles.caption, { color: colors.errorText }]}>
                {`Unknown placeholder${vm.preview.unknown.length === 1 ? '' : 's'}: ${vm.preview.unknown.map(u => `{{${u}}}`).join(', ')}`}
              </Text>
            ) : null}
          </>
        ) : null}

        {tab === 'versions' ? (
          viewing ? (
            <>
              <Button variant="ghost" size="sm" leftIcon={ArrowLeft} onPress={() => setViewing(null)}>
                All versions
              </Button>
              <Text style={[styles.label, { color: colors.text }]}>{`Version ${viewing.version}`}</Text>
              <LegalPreview document={viewing.content} checkboxes={viewing.checkboxes ?? []} rtl={rtl} testID="legal-version-text" />
            </>
          ) : (
            <>
              <Text style={[styles.label, { color: colors.text }]}>Published versions</Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>
                Published versions can’t be changed. Publishing again makes a new version.
              </Text>
              {d.versions.length === 0 ? (
                <Text style={[styles.body, { color: colors.textSecondary }]}>Nothing published yet.</Text>
              ) : (
                d.versions.map(v => (
                  <View key={v.id} style={[styles.version, { borderColor: colors.border }]} testID={`legal-version-${v.version}`}>
                    <View style={styles.flex}>
                      <Text style={[styles.bodyStrong, { color: colors.text }]}>
                        {`v${v.version}`}
                        {v.id === d.currentVersionId ? (
                          <Text style={[styles.caption, { color: colors.successText }]}>{'  In use'}</Text>
                        ) : null}
                      </Text>
                      <Text style={[styles.caption, { color: colors.textSecondary }]}>
                        {versionLine(v, kind, isTranslation)}
                      </Text>
                    </View>
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={Eye}
                      onPress={() =>
                        void vm.viewVersion(v.id).then(text => {
                          if (text) setViewing(text);
                        })
                      }
                    >
                      View
                    </Button>
                  </View>
                ))
              )}
            </>
          )
        ) : null}
      </FormLayout>

      <PublishDialog
        // A fresh dialog each time: today's date, nobody asked again.
        key={publishOpen ? 'open' : 'closed'}
        visible={publishOpen}
        kind={kind}
        language={language}
        unchecked={isTranslation && !d.translationChecked}
        firstPublish={d.versions.length === 0}
        busy={vm.publishing}
        onCancel={() => setPublishOpen(false)}
        onPublish={async choice => {
          await vm.publish(choice);
          setPublishOpen(false);
        }}
      />

      <ConfirmDialog
        visible={confirmBoilerplate}
        title="Replace the draft?"
        message="The draft is replaced with the boilerplate. Published versions don’t change."
        variant="warning"
        confirmLabel="Replace"
        onCancel={() => setConfirmBoilerplate(false)}
        onConfirm={() => {
          setConfirmBoilerplate(false);
          void vm.startFromBoilerplate();
        }}
      />

      <ConfirmDialog
        visible={!!vm.conflict}
        title="Someone else edited this draft"
        message={`${vm.conflict?.updatedBy ?? 'Another admin'} saved it at ${vm.conflict ? shortDate(vm.conflict.updatedAt) : ''}. Saving now replaces their changes.`}
        variant="danger"
        confirmLabel="Replace their changes"
        onCancel={vm.dismissConflict}
        onConfirm={() => void vm.save(true)}
      />

      <ConfirmDialog
        visible={confirmLeave}
        title="Leave without saving?"
        message="Your changes to the draft are lost. Published versions don’t change."
        variant="warning"
        confirmLabel="Leave"
        cancelLabel="Keep editing"
        onCancel={() => setConfirmLeave(false)}
        onConfirm={() => {
          setConfirmLeave(false);
          onClose();
        }}
      />
    </View>
  );
}

function Disclaimer() {
  const colors = useThemeColors();
  return (
    <View style={[styles.box, styles.checkRow, { borderColor: colors.warning, backgroundColor: colors.warning + '15' }]}>
      <AlertTriangle size={18} color={colors.warningText} />
      <Text style={[styles.caption, styles.flex, { color: colors.text }]}>{LEGAL_DISCLAIMER}</Text>
    </View>
  );
}

export { Disclaimer as LegalDisclaimer };

function PublishDialog({
  visible,
  kind,
  language,
  unchecked,
  firstPublish,
  busy,
  onCancel,
  onPublish,
}: {
  visible: boolean;
  kind: LegalDocumentKind;
  language: PatientLanguage;
  unchecked: boolean;
  firstPublish: boolean;
  busy: boolean;
  onCancel: () => void;
  onPublish: (choice: { effectiveDate: string; requiresReacceptance: boolean; confirmUnchecked: boolean }) => void;
}) {
  const colors = useThemeColors();
  const [effectiveDate, setEffectiveDate] = useState(() => todayDate());
  const [reaccept, setReaccept] = useState(false);
  const staff = isStaffDocument(kind);
  const dateOk = isValidDate(effectiveDate);

  const radio = (on: boolean, label: string, value: boolean, testID: string) => (
    <Pressable
      onPress={() => setReaccept(value)}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      testID={testID}
      style={styles.radioRow}
    >
      <View style={[styles.radio, { borderColor: on ? colors.primary : colors.borderStrong }]}>
        {on ? <View style={[styles.radioDot, { backgroundColor: colors.primary }]} /> : null}
      </View>
      <Text style={[styles.caption, styles.flex, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <ConfirmDialog
      visible={visible}
      title={`Publish ${LEGAL_DOCUMENT_LABELS[kind].toLowerCase()} (${language})`}
      message="The organization’s details are filled in now. Readers see this version from the moment you publish."
      variant={reaccept || unchecked ? 'warning' : 'info'}
      confirmLabel={unchecked ? 'Publish anyway' : 'Publish'}
      loading={busy}
      onCancel={onCancel}
      onConfirm={() => {
        if (!dateOk || busy) return;
        onPublish({ effectiveDate, requiresReacceptance: staff && reaccept, confirmUnchecked: unchecked });
      }}
    >
      <View style={styles.dialogBody} testID="legal-publish-dialog">
        <Text style={[styles.caption, { color: colors.text }]}>Effective date (shown on the document)</Text>
        <TextInput
          value={effectiveDate}
          onChangeText={setEffectiveDate}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={colors.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={10}
          accessibilityLabel="Effective date"
          testID="legal-effective-date"
          style={[styles.dateInput, { color: colors.text, borderColor: dateOk ? colors.border : colors.error }]}
        />
        {!dateOk ? (
          <Text style={[styles.caption, { color: colors.errorText }]}>Type the date as YYYY-MM-DD.</Text>
        ) : null}
        {staff ? (
          <View accessibilityRole="radiogroup" style={styles.radios}>
            <Text style={[styles.label, { color: colors.text }]}>Existing staff</Text>
            {radio(!reaccept, 'Small change: nobody is asked again.', false, 'legal-reaccept-no')}
            {radio(
              reaccept,
              `Staff must agree again: everyone sees this version once at their next sign-in, on the web and in the app.${
                firstPublish ? ' Choose this if existing staff never agreed to your organization’s own terms.' : ''
              }`,
              true,
              'legal-reaccept-yes',
            )}
          </View>
        ) : null}
        {unchecked ? (
          <View style={[styles.box, styles.checkRow, { borderColor: colors.warning, backgroundColor: colors.warning + '15' }]}>
            <AlertTriangle size={16} color={colors.warningText} />
            <Text style={[styles.caption, styles.flex, { color: colors.text }]}>
              {`This translation was generated, not checked by a native speaker. Patients agree to this text. Ask someone who reads ${language} to check it.`}
            </Text>
          </View>
        ) : null}
      </View>
    </ConfirmDialog>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.base },
  title: { ...typeStyles.sectionTitle },
  center: { padding: spacing.lg, alignItems: 'center', gap: spacing.md },
  content: { paddingHorizontal: spacing.base, gap: spacing.sm, paddingBottom: spacing.lg },
  body: { ...typeStyles.body },
  flex: { flex: 1 },
  label: { ...typeStyles.label },
  caption: { ...typeStyles.caption },
  bodyStrong: { ...typeStyles.bodyStrong },
  box: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.sm, gap: spacing.sm },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  markdown: {
    ...typeStyles.code,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    minHeight: 320,
    textAlignVertical: 'top',
  },
  rtlText: { writingDirection: 'rtl', textAlign: 'right' },
  helpToggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xs },
  help: { gap: 2 },
  tick: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  version: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  footer: { gap: spacing.xs },
  footerButtons: { flexDirection: 'row', gap: spacing.sm },
  dialogBody: { gap: spacing.sm, marginTop: spacing.sm, alignSelf: 'stretch' },
  dateInput: {
    ...typeStyles.code,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  radios: { gap: spacing.xs },
  radioRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});
