// apps/mobile/src/components/admin/sections/backup/BackupView.tsx
import React, { useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import {
  HardDriveDownload,
  CheckSquare,
  Square,
  Clock,
  Database,
  Server,
  Shield,
  ShieldAlert,
  Share2,
  Lock,
  FolderOpen,
  ChevronDown,
  ChevronUp,
  Smartphone,
  Trash2,
} from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../../utils/theme';
import { useBackupViewModel } from '../../../../viewModels/admin/useBackupViewModel';
import PassphraseModal from './PassphraseModal';
import { StorageFileRow } from './StorageFileRow';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import { WebOnlyPartRow } from '../../shared/WebOnlyPartRow';
import { isKeptOnServer, type BackupMode } from '@firstline/shared/admin';
import {
  PLAIN_BACKUP_BACK,
  PLAIN_BACKUP_CONFIRM,
  PLAIN_BACKUP_TITLE,
  isPlainBackup,
  plainBackupWarning,
} from '@firstline/shared/backup';
import {
  DELETE_BACKUP_TITLE,
  backupRequestStep,
  backupSourceLine,
  deleteBackupMessage,
  passphraseLengthLine,
} from '../../../../utils/admin/backupsApi';

export default function BackupView() {
  const colors = useThemeColors();
  const {
    backupMode,
    selectedTables,
    tableCounts,
    isCreating,
    progress,
    backups,
    backupsError,
    isLoadingBackups,
    progressKind,
    isExporting,
    showPassphraseModal,
    createPassphrase,
    setCreatePassphrase,
    storageFiles,
    storageFilesError,
    isLoadingStorageFiles,
    showStorageFiles,
    toggleStorageFiles,
    handleModeChange,
    toggleTable,
    selectAll,
    deselectAll,
    fetchBackups,
    isCreatingServer,
    requestServerBackup,
    requestPhoneBackup,
    plainAsk,
    confirmPlain,
    cancelPlain,
    deleteTarget,
    isDeleting,
    deleteError,
    askDelete,
    cancelDelete,
    confirmDelete,
    startExport,
    cancelExport,
    exportToFile,
    availableTables,
    selectableTables,
  } = useBackupViewModel();

  const getTableCount = (tableName: string) =>
    tableCounts.find((t) => t.tableName === tableName)?.count ?? 0;
  const getTableError = (tableName: string) =>
    tableCounts.find((t) => t.tableName === tableName)?.error;

  const totalSelectedRecords = selectedTables.reduce(
    (sum, t) => sum + getTableCount(t),
    0,
  );

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const passphraseRef = useRef<TextInput>(null);
  const step = backupRequestStep(createPassphrase);
  const lengthLine = passphraseLengthLine(createPassphrase);
  const busy = isCreating || isCreatingServer;
  const makeDisabled = busy || step === 'too-short';

  // What the last backup is doing or did, shown under the button that started it.
  const progressBlock = (
    <>
      {progress.phase !== 'idle' && progress.phase !== 'done' && progress.phase !== 'error' && (
        <View style={[styles.progressCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ActivityIndicator size="small" color={colors.primary} />
          <View style={styles.progressInfo}>
            <Text style={[styles.progressPhase, { color: colors.text }]}>
              {progress.phase === 'counting' && 'Counting records...'}
              {progress.phase === 'reading' && `Reading ${progress.tableName}...`}
              {progress.phase === 'packaging' && 'Packaging backup...'}
              {progress.phase === 'uploading' && 'Uploading to server...'}
              {progress.phase === 'server' && 'Making the backup on the server...'}
            </Text>
            {progress.total > 0 && (
              <Text style={[styles.progressCount, { color: colors.textSecondary }]}>
                {progress.current} / {progress.total}
              </Text>
            )}
          </View>
        </View>
      )}

      {progress.phase === 'done' && (
        <View
          testID="backup-done"
          style={[styles.progressCard, { backgroundColor: colors.success + '20', borderColor: colors.success }]}
        >
          <Database size={16} color={colors.success} />
          <Text style={[styles.progressPhase, styles.progressInfo, { color: colors.text }]}>
            {progress.message}
          </Text>
        </View>
      )}

      {progress.phase === 'error' && (
        <View
          testID="backup-error"
          style={[styles.progressCard, { backgroundColor: colors.error + '20', borderColor: colors.error }]}
        >
          <Text accessibilityRole="alert" style={[styles.progressPhase, styles.progressInfo, { color: colors.text }]}>
            {progress.message}
          </Text>
        </View>
      )}
    </>
  );

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={[styles.container, { backgroundColor: colors.background }]}
      refreshControl={
        <RefreshControl refreshing={isLoadingBackups} onRefresh={fetchBackups} />
      }
    >
      {/* Mode Selector */}
      <View style={styles.modeContainer}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Backup Mode</Text>
        <View style={[styles.modeToggle, { borderColor: colors.border }]}>
          {(['clinical', 'full_migration'] as BackupMode[]).map((mode) => (
            <TouchableOpacity
              key={mode}
              style={[
                styles.modeButton,
                backupMode === mode && {
                  backgroundColor: colors.primary,
                },
                backupMode !== mode && {
                  backgroundColor: colors.surface,
                },
              ]}
              onPress={() => handleModeChange(mode)}
            >
              {mode === 'clinical' ? (
                <Shield size={16} color={backupMode === mode ? colors.textInverse : colors.textSecondary} />
              ) : (
                <Server size={16} color={backupMode === mode ? colors.textInverse : colors.textSecondary} />
              )}
              <Text
                style={[
                  styles.modeButtonText,
                  {
                    color: backupMode === mode ? colors.textInverse : colors.text,
                  },
                ]}
              >
                {mode === 'clinical' ? 'Clinical Backup' : 'Full Migration'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={[styles.modeDescription, { color: colors.textSecondary }]}>
          {backupMode === 'clinical'
            ? 'Backs up patient data, notes, orders and messages.'
            : 'Full database export including user accounts for server migration. Excludes 2FA credentials.'}
        </Text>
      </View>

      {/* Passphrase: one box for both kinds of backup. It lives only in this screen's state. */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Encryption passphrase (optional)
        </Text>
        <Text style={[styles.modeDescription, { color: colors.textSecondary }]}>
          Encrypts the backup at rest, a server backup and a phone copy alike. At least 12
          characters. It is not kept on this phone: write it down somewhere safe.
        </Text>
        <View
          style={[
            styles.passphraseInput,
            { borderColor: colors.border, backgroundColor: colors.surface },
          ]}
        >
          <Lock size={16} color={colors.textSecondary} />
          <TextInput
            ref={passphraseRef}
            testID="backup-passphrase"
            accessibilityLabel="Encryption passphrase"
            style={[styles.passphraseTextInput, { color: colors.text }]}
            value={createPassphrase}
            onChangeText={setCreatePassphrase}
            placeholder="At least 12 characters"
            placeholderTextColor={colors.placeholder}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            textContentType="none"
            importantForAutofill="no"
          />
        </View>
        {lengthLine ? (
          <Text style={[styles.passphraseHint, { color: colors.text }]}>{lengthLine}</Text>
        ) : null}
        {isPlainBackup(createPassphrase) ? (
          <View
            testID="backup-plain-warning"
            accessible
            accessibilityRole="text"
            style={[styles.warningBox, { borderColor: colors.error, backgroundColor: colors.error + '14' }]}
          >
            <ShieldAlert size={16} color={colors.error} />
            <Text style={[styles.warningText, { color: colors.text }]}>
              <Text style={styles.warningStrong}>Not encrypted. </Text>
              {plainBackupWarning(null)}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Server backup: the first choice */}
      <View style={styles.section}>
        <View style={styles.titleRow}>
          <Server size={18} color={colors.textSecondary} />
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Server backup</Text>
        </View>
        <Text style={[styles.modeDescription, { color: colors.textSecondary }]}>
          Made on the server from its own database, with every table of the mode above. The
          first choice: it does not depend on what this phone holds.
        </Text>
        <TouchableOpacity
          testID="backup-make-server"
          accessibilityRole="button"
          accessibilityState={{ disabled: makeDisabled }}
          style={[
            styles.createButton,
            styles.spacedButton,
            { backgroundColor: colors.primary },
            makeDisabled && styles.disabledButton,
          ]}
          onPress={requestServerBackup}
          disabled={makeDisabled}
        >
          {isCreatingServer ? (
            <ActivityIndicator size="small" color={colors.textInverse} />
          ) : (
            <HardDriveDownload size={20} color={colors.textInverse} />
          )}
          <Text style={[styles.createButtonText, { color: colors.textInverse }]}>
            {isCreatingServer
              ? 'Making the server backup...'
              : backupMode === 'clinical'
                ? 'Make a clinical server backup'
                : 'Make a full migration server backup'}
          </Text>
          {step === 'go' && !isCreatingServer ? <Lock size={14} color={colors.textInverse} /> : null}
        </TouchableOpacity>
        {progressKind === 'server' ? progressBlock : null}
        {backupMode === 'full_migration' ? (
          <View style={styles.webRow}>
            <WebOnlyPartRow
              part="database-backups/auth-bundle"
              title="A backup with the sign-in data"
              testID="backup-auth-bundle-web"
            />
          </View>
        ) : null}
      </View>

      {/* Table Selection: a copy from this phone, the second choice */}
      <View style={styles.section}>
        <View style={styles.titleRow}>
          <Smartphone size={18} color={colors.textSecondary} />
          <Text style={[styles.sectionTitle, { color: colors.text }]}>A copy from this phone</Text>
        </View>
        <Text style={[styles.modeDescription, styles.belowText, { color: colors.textSecondary }]}>
          Only what this phone holds, read here and sent to the server. Use it when the server
          backup can't be made.
        </Text>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Tables ({selectedTables.length}/{selectableTables.length})
          </Text>
          <View style={styles.selectButtons}>
            <TouchableOpacity onPress={selectAll}>
              <Text style={[styles.selectButtonText, { color: colors.primary }]}>
                All
              </Text>
            </TouchableOpacity>
            <Text style={{ color: colors.textSecondary }}> / </Text>
            <TouchableOpacity onPress={deselectAll}>
              <Text style={[styles.selectButtonText, { color: colors.primary }]}>
                None
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {availableTables.map((tableName) => {
          // Only a server backup holds these: shown muted, never selected or counted.
          if (isKeptOnServer(tableName)) {
            return (
              <View
                key={tableName}
                testID={`backup-table-${tableName}`}
                style={[styles.tableRow, { borderBottomColor: colors.border }]}
                accessible
                accessibilityLabel={`${tableName}: kept on the server, not in a phone backup`}
                accessibilityState={{ disabled: true }}
              >
                <Server size={20} color={colors.textTertiary} />
                <Text style={[styles.tableName, { color: colors.textTertiary }]}>{tableName}</Text>
                <Text style={[styles.tableCount, { color: colors.textTertiary }]}>
                  Kept on the server
                </Text>
              </View>
            );
          }
          const isSelected = selectedTables.includes(tableName);
          const count = getTableCount(tableName);
          const readError = getTableError(tableName);
          const Icon = isSelected ? CheckSquare : Square;

          return (
            <TouchableOpacity
              key={tableName}
              testID={`backup-table-${tableName}`}
              style={[
                styles.tableRow,
                { borderBottomColor: colors.border },
              ]}
              onPress={() => toggleTable(tableName)}
            >
              <Icon
                size={20}
                color={isSelected ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.tableName,
                  { color: isSelected ? colors.text : colors.textSecondary },
                ]}
              >
                {tableName}
              </Text>
              {readError ? (
                <Text
                  style={[styles.tableCount, { color: colors.error }]}
                  accessibilityLabel={`${tableName}: couldn't read on this phone. ${readError}`}
                >
                  Couldn't read
                </Text>
              ) : (
                <Text style={[styles.tableCount, { color: colors.textSecondary }]}>
                  {count} records
                </Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Make the phone copy */}
      <View style={styles.sectionTight}>
        <TouchableOpacity
          testID="backup-make-phone"
          accessibilityRole="button"
          accessibilityState={{ disabled: makeDisabled || selectedTables.length === 0 }}
          style={[
            styles.createButton,
            styles.outlineButton,
            { borderColor: colors.borderStrong, backgroundColor: colors.surface },
            (makeDisabled || selectedTables.length === 0) && styles.disabledButton,
          ]}
          onPress={requestPhoneBackup}
          disabled={makeDisabled || selectedTables.length === 0}
        >
          {isCreating ? (
            <ActivityIndicator size="small" color={colors.text} />
          ) : (
            <Smartphone size={20} color={colors.text} />
          )}
          <Text style={[styles.createButtonText, { color: colors.text }]}>
            {isCreating ? 'Making the copy...' : 'Make a copy from this phone'}
          </Text>
        </TouchableOpacity>

        {selectedTables.length > 0 && (
          <Text style={[styles.summaryText, { color: colors.textSecondary }]}>
            {selectedTables.length} tables, ~{totalSelectedRecords} records
          </Text>
        )}

        {progressKind === 'phone' ? progressBlock : null}
      </View>

      {/* Backup History */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Backup History
        </Text>

        {isLoadingBackups && backups.length === 0 && (
          <ActivityIndicator
            size="small"
            color={colors.primary}
            style={styles.loadingIndicator}
          />
        )}

        {!isLoadingBackups && backupsError && (
          <Text accessibilityRole="alert" style={[styles.emptyText, { color: colors.error }]}>
            {backupsError}
          </Text>
        )}

        {!isLoadingBackups && !backupsError && backups.length === 0 && (
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            No backups yet. Create your first backup above.
          </Text>
        )}

        {backups.map((backup) => (
          <View
            key={backup.id}
            style={[
              styles.backupCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.backupHeader}>
              <View style={styles.backupTitleRow}>
                <HardDriveDownload size={16} color={colors.textSecondary} />
                <Text style={[styles.backupName, { color: colors.text }]}>
                  {backup.fileName}
                </Text>
              </View>
              <View
                style={[
                  styles.modeBadge,
                  {
                    backgroundColor:
                      backup.backupMode === 'full_migration'
                        ? (colors.warning) + '20'
                        : colors.primary + '20',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modeBadgeText,
                    {
                      color:
                        backup.backupMode === 'full_migration'
                          ? colors.warning
                          : colors.primary,
                    },
                  ]}
                >
                  {backup.backupMode === 'full_migration' ? 'Migration' : 'Clinical'}
                </Text>
              </View>
              {backup.encrypted && (
                <View style={[styles.modeBadge, { backgroundColor: '#7c3aed20' }]}>
                  <Lock size={10} color="#7c3aed" />
                </View>
              )}
            </View>

            <View style={styles.backupMeta}>
              <View style={styles.metaItem}>
                <Clock size={12} color={colors.textSecondary} />
                <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                  {formatDate(backup.createdAt)}
                </Text>
              </View>
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                {formatFileSize(backup.fileSize)}
              </Text>
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                {backup.totalRecords} records
              </Text>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor:
                      backup.status === 'available'
                        ? (colors.success || '#22c55e') + '20'
                        : backup.status === 'failed'
                          ? (colors.error || '#ef4444') + '20'
                          : colors.primary + '20',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    {
                      color:
                        backup.status === 'available'
                          ? colors.success || '#22c55e'
                          : backup.status === 'failed'
                            ? colors.error || '#ef4444'
                            : colors.primary,
                    },
                  ]}
                >
                  {backup.status}
                </Text>
              </View>
            </View>

            <Text style={[styles.metaText, styles.sourceLine, { color: colors.textSecondary }]}>
              {backupSourceLine(backup)}
              {backup.createdByName ? ` by ${backup.createdByName}` : ''}
            </Text>

            {/* Actions: export (available backups) and delete (asks first) */}
            <View style={[styles.actionsRow, { borderTopColor: colors.border }]}>
              {backup.status === 'available' && (
                <TouchableOpacity
                  style={[styles.exportButton, isExporting && styles.disabledButton]}
                  onPress={() => startExport(backup.id)}
                  disabled={isExporting}
                  accessibilityRole="button"
                >
                  <Share2 size={14} color={colors.text} />
                  <Text style={[styles.exportButtonText, { color: colors.text }]}>
                    Export Encrypted
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                testID={`backup-delete-${backup.id}`}
                style={[styles.exportButton, isDeleting && styles.disabledButton]}
                onPress={() => askDelete(backup)}
                disabled={isDeleting}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${backup.fileName}`}
              >
                <Trash2 size={14} color={colors.error} />
                <Text style={[styles.exportButtonText, { color: colors.error }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        <View style={styles.webRow}>
          <WebOnlyPartRow part="database-backups/restore" title="Restore a backup" testID="backup-restore-web" />
        </View>
      </View>

      {/* Storage File Browser */}
      <View style={styles.section}>
        <TouchableOpacity
          style={[styles.storageHeader, { borderColor: colors.border }]}
          onPress={toggleStorageFiles}
        >
          <View style={styles.storageHeaderLeft}>
            <FolderOpen size={18} color={colors.textSecondary} />
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Storage Files
            </Text>
          </View>
          {showStorageFiles ? (
            <ChevronUp size={18} color={colors.textSecondary} />
          ) : (
            <ChevronDown size={18} color={colors.textSecondary} />
          )}
        </TouchableOpacity>

        {showStorageFiles && (
          <View style={styles.storageContent}>
            {isLoadingStorageFiles ? (
              <ActivityIndicator
                size="small"
                color={colors.primary}
                style={styles.loadingIndicator}
              />
            ) : storageFilesError ? (
              <Text accessibilityRole="alert" style={[styles.emptyText, { color: colors.error }]}>
                {storageFilesError}
              </Text>
            ) : storageFiles.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                No backup files found in object storage.
              </Text>
            ) : (
              storageFiles.map((file) => (
                <StorageFileRow
                  key={file.key}
                  file={file}
                  meta={`${formatFileSize(file.fileSize)}${file.lastModified ? ` · ${formatDate(file.lastModified)}` : ''}`}
                />
              ))
            )}
          </View>
        )}
      </View>

      <View style={styles.bottomSpacer} />

      {/* Passphrase Modal */}
      <PassphraseModal
        visible={showPassphraseModal}
        title="Export Backup"
        requireConfirmation
        isLoading={isExporting}
        onSubmit={exportToFile}
        onCancel={cancelExport}
      />

      {/* Before a backup without a passphrase: the web's question, word for word */}
      <ConfirmDialog
        visible={plainAsk !== null}
        title={PLAIN_BACKUP_TITLE}
        message={plainBackupWarning(plainAsk?.mode ?? null)}
        variant="danger"
        confirmLabel={PLAIN_BACKUP_CONFIRM}
        cancelLabel={PLAIN_BACKUP_BACK}
        onConfirm={confirmPlain}
        onCancel={() => {
          cancelPlain();
          // Back to the box, as on the web.
          setTimeout(() => passphraseRef.current?.focus(), 300);
        }}
      />

      {/* Delete asks first (D10) */}
      <ConfirmDialog
        visible={deleteTarget !== null}
        title={DELETE_BACKUP_TITLE}
        message={deleteBackupMessage(deleteTarget?.fileName ?? '')}
        variant="danger"
        confirmLabel="Delete"
        onConfirm={() => void confirmDelete()}
        onCancel={cancelDelete}
        loading={isDeleting}
      >
        {deleteError ? (
          <Text accessibilityRole="alert" style={[styles.dialogError, { color: colors.error }]}>
            {deleteError}
          </Text>
        ) : null}
      </ConfirmDialog>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sectionTight: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  belowText: {
    marginBottom: spacing.sm,
  },
  spacedButton: {
    marginTop: spacing.md,
  },
  outlineButton: {
    borderWidth: 1,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  warningText: {
    flex: 1,
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.4),
  },
  warningStrong: {
    fontWeight: '700',
  },
  webRow: {
    marginTop: spacing.md,
  },
  sourceLine: {
    marginTop: spacing.xs,
  },
  actionsRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: spacing.sm,
  },
  dialogError: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.4),
    textAlign: 'center',
  },
  container: {
    flex: 1,
  },
  modeContainer: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  modeToggle: {
    flexDirection: 'row',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: spacing.sm,
  },
  modeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  modeButtonText: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
  },
  modeDescription: {
    fontSize: typography.fontSize.xs,
    marginTop: spacing.xs,
    lineHeight: 18,
  },
  section: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: typography.fontSize.md,
    fontWeight: '700',
  },
  selectButtons: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectButtonText: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
  tableName: {
    flex: 1,
    fontSize: typography.fontSize.sm,
  },
  tableCount: {
    fontSize: typography.fontSize.xs,
  },
  createButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    borderRadius: borderRadius.md,
    gap: spacing.sm,
  },
  createButtonText: {
    fontSize: typography.fontSize.md,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.5,
  },
  summaryText: {
    textAlign: 'center',
    fontSize: typography.fontSize.xs,
    marginTop: spacing.xs,
  },
  progressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  progressInfo: {
    flex: 1,
  },
  progressPhase: {
    fontSize: typography.fontSize.sm,
    fontWeight: '500',
  },
  progressCount: {
    fontSize: typography.fontSize.xs,
    marginTop: 2,
  },
  loadingIndicator: {
    marginTop: spacing.lg,
  },
  emptyText: {
    textAlign: 'center',
    fontSize: typography.fontSize.sm,
    marginTop: spacing.md,
  },
  backupCard: {
    borderRadius: borderRadius.md,
    borderWidth: 1,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  backupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  backupName: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
    flex: 1,
  },
  modeBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  modeBadgeText: {
    fontSize: typography.fontSize.xs,
    fontWeight: '600',
  },
  backupMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.sm,
    flexWrap: 'wrap',
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: typography.fontSize.xs,
  },
  statusBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  statusText: {
    fontSize: typography.fontSize.xs,
    fontWeight: '600',
  },
  passphraseInput: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  passphraseTextInput: {
    flex: 1,
    paddingVertical: spacing.sm,
    fontSize: typography.fontSize.sm,
  },
  passphraseHint: {
    fontSize: typography.fontSize.xs,
    marginTop: spacing.xs,
  },
  storageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  storageHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  storageContent: {
    marginTop: spacing.xs,
  },
  exportButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
  exportButtonText: {
    fontSize: typography.fontSize.xs,
    fontWeight: '600',
  },
  bottomSpacer: {
    height: 40,
  },
});
