// apps/mobile/src/viewModels/admin/useBackupViewModel.ts
import { useState, useCallback, useEffect } from 'react';
import { Platform, Alert, Share } from 'react-native';
import {
  TemporaryDirectoryPath,
  writeFile,
  unlink,
  exists,
} from '@dr.pogodin/react-native-fs';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { getApiUrl } from '../../config';
import { storageUtils } from '../../utils/storage';
import { assertUploadAllowed } from '../../services/demoUploads';
import { powerSyncService } from '../../services/powersync/PowerSyncService';
import {
  CLINICAL_BACKUP_TABLES,
  FULL_MIGRATION_TABLES,
  isKeptOnServer,
  type BackupMode,
  type BackupSummary,
  type BackupTableManifest,
} from '@firstline/shared/admin';
import { BACKUP_FILE_EXTENSION } from '@firstline/shared/backup';
import {
  uploadErrorMessage,
  uploadWithRefusalRetry,
  type UploadAnswer,
} from '../../utils/backupUpload';
import { errorForLog, serverAnswerError } from '../../utils/logSafe';
import { readListAnswer, unreachableList } from '../../utils/admin/listAnswer';
import {
  BACKUP_LIST_LIMIT,
  backupRequestStep,
  createServerBackup,
  deleteBackup,
  serverBackupDoneLine,
  type BackupCallDeps,
} from '../../utils/admin/backupsApi';

/**
 * The plain-backup question waiting for an answer: which backup it is about (one made on the
 * server, or this phone's copy) and in which mode. Null when nothing is asked.
 */
export interface PlainBackupAsk {
  kind: 'server' | 'phone';
  mode: BackupMode;
}

async function callDeps(): Promise<BackupCallDeps> {
  return { fetch, apiUrl: getApiUrl(), token: await storageUtils.getToken() };
}

// Simple SHA-256 is not available in Hermes — use a checksum placeholder
// or skip checksum on mobile (server will accept without one)
const APP_VERSION = '1.0.0'; // TODO: pull from app config

export interface BackupProgress {
  phase: 'idle' | 'counting' | 'reading' | 'packaging' | 'uploading' | 'server' | 'done' | 'error';
  current: number;
  total: number;
  tableName?: string;
  message?: string;
}

/**
 * A table's local row count. `count` is null and `error` says why when the phone couldn't read
 * the table, so a read failure never looks like an empty table. Kept-on-server tables
 * (KEPT_ON_SERVER_TABLES) have no count: the phone doesn't hold them.
 */
export interface TableCount {
  tableName: string;
  count: number | null;
  error?: string;
}

function readError(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Could not read this table';
}

/** A mode's backup tables, in list order (the kept-on-server ones included, for the screen). */
function tablesOf(mode: BackupMode): string[] {
  return mode === 'full_migration' ? [...FULL_MIGRATION_TABLES] : [...CLINICAL_BACKUP_TABLES];
}

/**
 * The tables a phone backup can hold: a mode's tables without KEPT_ON_SERVER_TABLES, which
 * no phone holds. They are never selected, counted or read.
 */
export function phoneBackupTables(mode: BackupMode): string[] {
  return tablesOf(mode).filter((t) => !isKeptOnServer(t));
}

export function useBackupViewModel() {
  const [backupMode, setBackupMode] = useState<BackupMode>('clinical');
  const [selectedTables, setSelectedTables] = useState<string[]>(() =>
    phoneBackupTables('clinical'),
  );
  const [tableCounts, setTableCounts] = useState<TableCount[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [progress, setProgress] = useState<BackupProgress>({
    phase: 'idle',
    current: 0,
    total: 0,
  });
  const [backups, setBackups] = useState<BackupSummary[]>([]);
  const [backupsError, setBackupsError] = useState<string | null>(null);
  const [isLoadingBackups, setIsLoadingBackups] = useState(false);
  const [createPassphrase, setCreatePassphrase] = useState('');
  // Which backup the progress line is about: the server's or this phone's copy.
  const [progressKind, setProgressKind] = useState<'server' | 'phone'>('phone');

  // Every table of the mode, for the list on screen (kept-on-server ones shown, not selectable)
  const availableTables = useCallback(() => tablesOf(backupMode), [backupMode]);

  // The tables a phone backup can hold in this mode
  const selectableTables = useCallback(() => phoneBackupTables(backupMode), [backupMode]);

  // When mode changes, update selected tables
  const handleModeChange = useCallback(
    (mode: BackupMode) => {
      setBackupMode(mode);
      setSelectedTables(phoneBackupTables(mode));
    },
    [],
  );

  // Toggle individual table selection (a kept-on-server table can't be selected)
  const toggleTable = useCallback((tableName: string) => {
    if (isKeptOnServer(tableName)) return;
    setSelectedTables((prev) =>
      prev.includes(tableName)
        ? prev.filter((t) => t !== tableName)
        : [...prev, tableName],
    );
  }, []);

  // Select/deselect all
  const selectAll = useCallback(() => {
    setSelectedTables(selectableTables());
  }, [selectableTables]);

  const deselectAll = useCallback(() => {
    setSelectedTables([]);
  }, []);

  // Count records per table from local PowerSync DB (only the tables a phone holds)
  const loadTableCounts = useCallback(async () => {
    const tables = selectableTables();
    // A backup on its way keeps its line; counting shows only otherwise.
    setProgress((p) =>
      ['reading', 'packaging', 'uploading', 'server'].includes(p.phase)
        ? p
        : { phase: 'counting', current: 0, total: tables.length },
    );
    const counts: TableCount[] = [];

    for (const tableName of tables) {
      try {
        const count = await powerSyncService.count(tableName);
        counts.push({ tableName, count });
      } catch (error) {
        counts.push({ tableName, count: null, error: readError(error) });
      }
    }

    setTableCounts(counts);
    // Only the counting line is cleared: a backup's line (made meanwhile) stays.
    setProgress((p) => (p.phase === 'counting' ? { phase: 'idle', current: 0, total: 0 } : p));
  }, [selectableTables]);

  // Create backup
  const createBackup = useCallback(async () => {
    // A kept-on-server table never goes in a phone backup, even if it was selected somehow.
    const toRead = selectedTables.filter((t) => !isKeptOnServer(t));
    if (toRead.length === 0) {
      Alert.alert('No Tables Selected', 'Please select at least one table to backup.');
      return;
    }

    setIsCreating(true);
    setProgressKind('phone');
    const tempPath = `${TemporaryDirectoryPath}/backup-${Date.now()}.json`;

    try {
      // Demo server: a backup is a file upload and isn't sent. Before any data is read.
      assertUploadAllowed();

      // Phase 1: Read data from PowerSync
      const tablesData: Record<string, { columns: string[]; records: any[] }> = {};
      const manifest: BackupTableManifest[] = [];
      // Tables the phone couldn't read: left out of the backup and named, never sent as empty.
      const unread: string[] = [];

      for (let i = 0; i < toRead.length; i++) {
        const tableName = toRead[i];
        setProgress({
          phase: 'reading',
          current: i + 1,
          total: toRead.length,
          tableName,
        });

        try {
          const records = await powerSyncService.getAll<any>(tableName);
          const columns = records.length > 0 ? Object.keys(records[0]) : [];

          tablesData[tableName] = { columns, records };
          manifest.push({ tableName, recordCount: records.length, columns });
        } catch (error: any) {
          console.warn(`Failed to read table ${tableName}:`, errorForLog(error));
          unread.push(tableName);
        }
      }
      const readTables = toRead.filter((t) => !unread.includes(t));
      if (readTables.length === 0) {
        throw new Error(`None of the selected tables could be read on this phone: ${unread.join(', ')}`);
      }

      // Phase 2 + 3: package as JSON and upload. An older server refuses tables it doesn't
      // know with a 400 naming them: they are left out and the backup is sent once more.
      const token = await storageUtils.getToken();
      const apiUrl = getApiUrl();
      const encrypt = createPassphrase.length >= 12;

      const send = async (tables: string[]): Promise<UploadAnswer> => {
        setProgress({ phase: 'packaging', current: 0, total: 1 });
        const sentData: typeof tablesData = {};
        for (const t of tables) if (tablesData[t]) sentData[t] = tablesData[t];
        const sentManifest = manifest.filter((m) => tables.includes(m.tableName));
        const payload = {
          version: 1,
          backupMode,
          createdAt: new Date().toISOString(),
          deviceInfo: {
            platform: Platform.OS as 'ios' | 'android',
            appVersion: APP_VERSION,
          },
          tables: sentData,
        };
        await writeFile(tempPath, JSON.stringify(payload), 'utf8');

        setProgress({ phase: 'uploading', current: 0, total: 1 });
        const formData = new FormData();
        formData.append('file', {
          uri: `file://${tempPath}`,
          type: 'application/json',
          name: `backup-${Date.now()}.json`,
        } as any);
        formData.append('tables', JSON.stringify(sentManifest));
        formData.append('totalRecords', String(sentManifest.reduce((sum, t) => sum + t.recordCount, 0)));
        formData.append('backupMode', backupMode);
        formData.append(
          'deviceInfo',
          JSON.stringify({
            platform: Platform.OS,
            appVersion: APP_VERSION,
          }),
        );
        // Include passphrase for at-rest encryption if provided
        if (encrypt) formData.append('passphrase', createPassphrase);

        const response = await fetch(`${apiUrl}/admin/POST/backups/upload`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        });
        const body = await response.json().catch(() => ({}));
        return { status: response.status, ok: response.ok, body };
      };

      const outcome = await uploadWithRefusalRetry(readTables, send);
      if (outcome.leftOut.length > 0) {
        // This server doesn't take them: keep them out of the selection too.
        setSelectedTables((prev) => prev.filter((t) => !outcome.leftOut.includes(t)));
      }
      if (!outcome.answer.ok) throw serverAnswerError(uploadErrorMessage(outcome.answer), outcome.answer.status);

      const sentManifest = manifest.filter((m) => outcome.sentTables.includes(m.tableName));
      const totalRecords = sentManifest.reduce((sum, t) => sum + t.recordCount, 0);
      const leftOutNote =
        outcome.leftOut.length > 0
          ? `. Left out (this server doesn't take them): ${outcome.leftOut.join(', ')}`
          : '';
      const unreadNote = unread.length > 0 ? `. Not read on this phone: ${unread.join(', ')}` : '';

      setCreatePassphrase('');
      setProgress({
        phase: 'done',
        current: 1,
        total: 1,
        message: `Backup created${encrypt ? ' (encrypted)' : ''}: ${totalRecords} records from ${sentManifest.filter((t) => t.recordCount > 0).length} tables${leftOutNote}${unreadNote}`,
      });

      // Refresh backup list
      await fetchBackups();
    } catch (error: any) {
      console.error('Backup creation failed:', errorForLog(error));
      setProgress({
        phase: 'error',
        current: 0,
        total: 0,
        message: error.message || 'Backup failed',
      });
      Alert.alert('Backup Failed', error.message || 'An error occurred while creating the backup.');
    } finally {
      setIsCreating(false);
      // Clean up temp file
      try {
        if (await exists(tempPath)) {
          await unlink(tempPath);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
  }, [selectedTables, backupMode, createPassphrase]);

  // Fetch existing backups from API. A refusal or failure is said (backupsError), never shown
  // as "No backups yet".
  const fetchBackups = useCallback(async () => {
    setIsLoadingBackups(true);
    try {
      const token = await storageUtils.getToken();
      const apiUrl = getApiUrl();

      const response = await fetch(`${apiUrl}/admin/GET/backups?limit=${BACKUP_LIST_LIMIT}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const answer = await readListAnswer<BackupSummary>(response, 'backups', "Couldn't load the backups");
      setBackupsError(answer.error);
      if (!answer.error) setBackups(answer.items);
    } catch (error) {
      console.error('Failed to fetch backups:', errorForLog(error));
      setBackupsError(unreachableList().error);
    } finally {
      setIsLoadingBackups(false);
    }
  }, []);

  // ── A backup made on the server (the first choice) ──
  const [isCreatingServer, setIsCreatingServer] = useState(false);
  const [plainAsk, setPlainAsk] = useState<PlainBackupAsk | null>(null);

  const makeServerBackup = useCallback(async (mode: BackupMode, passphrase: string) => {
    setIsCreatingServer(true);
    setProgressKind('server');
    setProgress({ phase: 'server', current: 0, total: 0 });
    const encrypted = backupRequestStep(passphrase) === 'go';
    try {
      const made = await createServerBackup(await callDeps(), mode, passphrase);
      // The passphrase is gone from the screen once the server has it.
      setCreatePassphrase('');
      setProgress({ phase: 'done', current: 1, total: 1, message: serverBackupDoneLine(made, encrypted) });
      await fetchBackups();
    } catch (error: any) {
      console.error('Server backup failed:', errorForLog(error));
      const message = error?.message || 'The server backup was not made.';
      setProgress({ phase: 'error', current: 0, total: 0, message });
    } finally {
      setIsCreatingServer(false);
    }
  }, [fetchBackups]);

  /** The server backup button: an empty passphrase asks first, as on the web. */
  const requestServerBackup = useCallback(() => {
    const step = backupRequestStep(createPassphrase);
    if (step === 'too-short') return;
    if (step === 'ask-plain') {
      setPlainAsk({ kind: 'server', mode: backupMode });
      return;
    }
    void makeServerBackup(backupMode, createPassphrase);
  }, [createPassphrase, backupMode, makeServerBackup]);

  /** The phone-copy button: the same question first when there is no passphrase. */
  const requestPhoneBackup = useCallback(() => {
    const step = backupRequestStep(createPassphrase);
    if (step === 'too-short') return;
    if (step === 'ask-plain') {
      setPlainAsk({ kind: 'phone', mode: backupMode });
      return;
    }
    void createBackup();
  }, [createPassphrase, backupMode, createBackup]);

  /** "Make it without a passphrase": the one way to a plain backup. */
  const confirmPlain = useCallback(() => {
    const ask = plainAsk;
    setPlainAsk(null);
    if (!ask) return;
    // Only while still plain and in the mode the question named: anything changed asks again.
    if (backupRequestStep(createPassphrase) !== 'ask-plain' || ask.mode !== backupMode) return;
    if (ask.kind === 'server') void makeServerBackup(ask.mode, '');
    else void createBackup();
  }, [plainAsk, createPassphrase, backupMode, makeServerBackup, createBackup]);

  /** "Add a passphrase": nothing is made. */
  const cancelPlain = useCallback(() => setPlainAsk(null), []);

  // ── Deleting a backup (asks first, D10) ──
  const [deleteTarget, setDeleteTarget] = useState<BackupSummary | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const askDelete = useCallback((backup: BackupSummary) => {
    setDeleteError(null);
    setDeleteTarget(backup);
  }, []);

  const cancelDelete = useCallback(() => {
    if (isDeleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
  }, [isDeleting]);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteBackup(await callDeps(), deleteTarget.id);
      setBackups((prev) => prev.filter((b) => b.id !== deleteTarget.id));
      setDeleteTarget(null);
      await fetchBackups();
    } catch (error: any) {
      console.error('Backup delete failed:', errorForLog(error));
      setDeleteError(error?.message || 'The backup was not deleted.');
    } finally {
      setIsDeleting(false);
    }
  }, [deleteTarget, fetchBackups]);

  // ── Storage file browser state ──
  interface StorageFile {
    key: string;
    fileName: string;
    fileSize: number;
    lastModified: string | null;
    downloadUrl: string | null;
  }

  const [storageFiles, setStorageFiles] = useState<StorageFile[]>([]);
  const [storageFilesError, setStorageFilesError] = useState<string | null>(null);
  const [isLoadingStorageFiles, setIsLoadingStorageFiles] = useState(false);
  const [showStorageFiles, setShowStorageFiles] = useState(false);

  const fetchStorageFiles = useCallback(async () => {
    try {
      setIsLoadingStorageFiles(true);
      const token = await storageUtils.getToken();
      const apiUrl = getApiUrl();

      const response = await fetch(
        `${apiUrl}/admin/GET/backups/storage-files`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const answer = await readListAnswer<StorageFile>(response, 'files', "Couldn't load the files in storage");
      setStorageFilesError(answer.error);
      if (!answer.error) setStorageFiles(answer.items);
    } catch (error) {
      console.error('Failed to fetch storage files:', errorForLog(error));
      setStorageFilesError(unreachableList().error);
    } finally {
      setIsLoadingStorageFiles(false);
    }
  }, []);

  const toggleStorageFiles = useCallback(() => {
    const next = !showStorageFiles;
    setShowStorageFiles(next);
    if (next) fetchStorageFiles();
  }, [showStorageFiles, fetchStorageFiles]);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [showPassphraseModal, setShowPassphraseModal] = useState(false);
  const [exportBackupId, setExportBackupId] = useState<string | null>(null);

  // Start export flow — show passphrase modal
  const startExport = useCallback((backupId: string) => {
    setExportBackupId(backupId);
    setShowPassphraseModal(true);
  }, []);

  const cancelExport = useCallback(() => {
    setShowPassphraseModal(false);
    setExportBackupId(null);
  }, []);

  // Export a backup as encrypted .firstline-backup file via share sheet.
  // Uses the server's download-encrypted endpoint — no local crypto needed.
  const exportToFile = useCallback(async (passphrase: string) => {
    if (!exportBackupId) return;

    setIsExporting(true);
    const tempPath = `${TemporaryDirectoryPath}/backup-${Date.now()}${BACKUP_FILE_EXTENSION}`;

    try {
      const token = await storageUtils.getToken();
      const apiUrl = getApiUrl();

      // Ask server to encrypt and return the file
      const res = await fetch(
        `${apiUrl}/admin/POST/backups/${exportBackupId}/download-encrypted`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ passphrase }),
        },
      );

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw serverAnswerError(err.message || `Download failed (${res.status})`, res.status);
      }

      // Get Content-Disposition filename
      const contentDisposition = res.headers.get('Content-Disposition') || '';
      const serverFileName =
        contentDisposition.match(/filename="(.+)"/)?.[1] || `backup${BACKUP_FILE_EXTENSION}`;

      // Write encrypted bytes to temp file
      const arrayBuffer = await res.arrayBuffer();
      const base64Data = Buffer.from(arrayBuffer).toString('base64');
      await writeFile(tempPath, base64Data, 'base64');

      setShowPassphraseModal(false);

      // Share via system share sheet
      if (Platform.OS === 'ios') {
        await Share.share({ url: `file://${tempPath}` });
      } else {
        const downloadDir = ReactNativeBlobUtil.fs.dirs.DownloadDir;
        const destPath = `${downloadDir}/${serverFileName}`;
        await ReactNativeBlobUtil.fs.cp(tempPath, destPath);
        await ReactNativeBlobUtil.android.actionViewIntent(destPath, 'application/octet-stream');
      }

      Alert.alert('Export Complete', 'Encrypted backup file has been exported.');
    } catch (error: any) {
      console.error('Export failed:', errorForLog(error));
      Alert.alert('Export Failed', error.message || 'An error occurred while exporting the backup.');
    } finally {
      setIsExporting(false);
      setExportBackupId(null);
      try {
        if (await exists(tempPath)) {
          await unlink(tempPath);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
  }, [exportBackupId]);

  // Load initial data
  useEffect(() => {
    loadTableCounts();
    fetchBackups();
  }, []);

  // Reload counts when mode changes
  useEffect(() => {
    loadTableCounts();
  }, [backupMode]);

  return {
    // State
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
    // Actions
    handleModeChange,
    toggleTable,
    selectAll,
    deselectAll,
    fetchBackups,
    // A backup made on the server, the plain-backup question, deleting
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
    storageFiles,
    storageFilesError,
    isLoadingStorageFiles,
    showStorageFiles,
    toggleStorageFiles,
    availableTables: availableTables(),
    selectableTables: selectableTables(),
  };
}
