// apps/mobile/src/screens/user-profile/components/BackupCodesSection.tsx
// "Backup codes" in the authenticator sheet: how many are left, and making a new set of ten
// after asking for the password again. The codes are shown once (Copy / Save file as .txt, D11),
// and are forgotten when the sheet closes. Requests and wording: utils/backupCodes.ts; the file:
// utils/backupCodesFile.ts.

import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { copySensitive } from '../../../services/sensitiveClipboard';
import { TemporaryDirectoryPath, unlink, writeFile } from '@dr.pogodin/react-native-fs';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { KeyRound } from 'lucide-react-native';
import { BACKUP_CODES_SAVE_HINT_PHONE, type RecoveryCodesStatus } from '@firstline/shared/2fa';
import { Button, buttonContentColor } from '../../../components/ui/Button';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { getApiUrl } from '../../../config';
import { TokenStorage } from '../../../services/TokenStorage';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import {
  BACKUP_CODES_KEEP_SAFE,
  BACKUP_CODES_REPLACE_NOTE,
  backupCodesStatusLabel,
  backupCodesText,
  fetchBackupCodesStatus,
  hasBackupCodeSet,
  makeBackupCodes,
} from '../../../utils/backupCodes';
import { SAVED_TO_DOWNLOADS, saveBackupCodesFile } from '../../../utils/backupCodesFile';
import { SYSTEM_MONO_FAMILY } from '../../../theme/typography';

const SIGNED_OUT = 'Your session has ended. Sign in again, then try once more.';

interface BackupCodesSectionProps {
  /** The sheet is open: load the count. Closing forgets codes and password. */
  visible: boolean;
  userEmail: string;
  /** An authenticator was just set up in the sheet: offer to make codes. */
  justSetUp: boolean;
  onDismissOffer: () => void;
}

type Step = 'idle' | 'password' | 'codes';

export const BackupCodesSection: React.FC<BackupCodesSectionProps> = ({
  visible,
  userEmail,
  justSetUp,
  onDismissOffer,
}) => {
  const colors = useThemeColors();
  const [status, setStatus] = useState<RecoveryCodesStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<Step>('idle');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState('');

  const load = useCallback(async () => {
    const token = TokenStorage.getAuthToken();
    if (!token) {
      setStatusError(SIGNED_OUT);
      return;
    }
    setLoading(true);
    const result = await fetchBackupCodesStatus(getApiUrl(), token);
    setLoading(false);
    if (result.ok) {
      setStatus(result.status);
      setStatusError(null);
    } else {
      setStatusError(result.message);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      load();
    } else {
      setStep('idle');
      setPassword('');
      setError('');
      setCodes([]);
      setCopied(false);
      setSavedNote('');
    }
  }, [visible, load]);

  const exists = hasBackupCodeSet(status);
  const offer = justSetUp && !exists;

  const submit = async () => {
    if (!password || busy) return;
    const token = TokenStorage.getAuthToken();
    if (!token) {
      setError(SIGNED_OUT);
      return;
    }
    setBusy(true);
    setError('');
    const result = await makeBackupCodes(getApiUrl(), token, password);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setPassword('');
    setCodes(result.codes);
    setStatus({ remaining: result.codes.length, createdAt: result.createdAt });
    setStatusError(null);
    setStep('codes');
    onDismissOffer();
  };

  const copyAll = () => {
    copySensitive(backupCodesText(codes, userEmail));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const saveFile = async () => {
    if (saving) return;
    setSaving(true);
    setSavedNote('');
    const outcome = await saveBackupCodesFile(codes, userEmail, {
      platform: Platform.OS,
      tempDir: TemporaryDirectoryPath,
      writeFile: (path, text) => writeFile(path, text, 'utf8'),
      removeFile: (path) => unlink(path),
      shareFile: async (path) => {
        await Share.share({ url: `file://${path}` });
      },
      saveToDownloads: async (path, name) => {
        await ReactNativeBlobUtil.MediaCollection.copyToMediaStore(
          { name, parentFolder: '', mimeType: 'text/plain' },
          'Download',
          path,
        );
      },
      shareText: async (text) => {
        await Share.share({ message: text }).catch(() => {});
      },
    }).catch(() => null);
    setSaving(false);
    if (outcome === 'downloads') setSavedNote(SAVED_TO_DOWNLOADS);
  };

  const finish = () => {
    setCodes([]);
    setCopied(false);
    setSavedNote('');
    setStep('idle');
  };

  return (
    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.headerRow}>
        <KeyRound size={18} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Backup codes</Text>
        {loading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : statusError ? null : (
          <Text style={[styles.count, { color: colors.textSecondary }]}>{backupCodesStatusLabel(status)}</Text>
        )}
      </View>
      <Text style={[styles.text, { color: colors.textSecondary }]}>
        For signing in when you can't use your authenticator app.
      </Text>
      {statusError ? <Text style={[styles.error, { color: colors.error }]}>{statusError}</Text> : null}

      {step === 'idle' && (
        <>
          {offer && (
            <Text style={[styles.text, { color: colors.text }]}>
              Authenticator added. Make backup codes too, in case you lose this phone.
            </Text>
          )}
          <Button variant={offer ? 'default' : 'outline'} onPress={() => setStep('password')} style={styles.button}>
            {exists ? 'Make a new set' : 'Make backup codes'}
          </Button>
          {exists && (
            <Text style={[styles.note, { color: colors.textSecondary }]}>{BACKUP_CODES_REPLACE_NOTE}</Text>
          )}
          {offer && (
            <Button variant="ghost" onPress={onDismissOffer} style={styles.button}>
              Not now
            </Button>
          )}
        </>
      )}

      {step === 'password' && (
        <>
          <Text style={[styles.text, { color: colors.text }]}>
            {exists
              ? 'Enter your password to make a new set. The old codes stop working.'
              : 'Enter your password to make your backup codes.'}
          </Text>
          <TextInput
            style={[
              styles.input,
              { borderColor: colors.border, backgroundColor: colors.background, color: colors.text },
            ]}
            placeholder="Password"
            placeholderTextColor={colors.placeholder}
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              setError('');
            }}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="password"
            textContentType="password"
            editable={!busy}
            onSubmitEditing={submit}
            accessibilityLabel="Password"
          />
          {error ? <Text style={[styles.error, { color: colors.error }]}>{error}</Text> : null}
          <View style={styles.row}>
            <Button
              variant="outline"
              onPress={() => {
                setStep('idle');
                setPassword('');
                setError('');
              }}
              disabled={busy}
              style={styles.rowButton}
            >
              Cancel
            </Button>
            <Button variant="default" onPress={submit} disabled={!password || busy} style={styles.rowButton}>
              {busy ? (
                <ActivityIndicator size="small" color={buttonContentColor('default', colors, true)} />
              ) : (
                'Make codes'
              )}
            </Button>
          </View>
        </>
      )}

      {step === 'codes' && (
        <>
          <View style={[styles.codeList, { backgroundColor: colors.backgroundSecondary }]}>
            {codes.map((code, i) => (
              <Text key={code} style={[styles.code, { color: colors.text }]} selectable>
                {`${String(i + 1).padStart(2, ' ')}. ${code}`}
              </Text>
            ))}
          </View>
          <Text style={[styles.text, { color: colors.text }]}>{BACKUP_CODES_KEEP_SAFE}</Text>
          <View style={styles.row}>
            <Button variant="outline" onPress={copyAll} style={styles.rowButton}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <Button variant="outline" onPress={saveFile} disabled={saving} style={styles.rowButton}>
              Save file
            </Button>
          </View>
          <Text style={[styles.hint, { color: colors.textSecondary }]}>{BACKUP_CODES_SAVE_HINT_PHONE}</Text>
          {savedNote ? <Text style={[styles.hint, { color: colors.text }]}>{savedNote}</Text> : null}
          <Button variant="default" onPress={finish} style={styles.button}>
            Done
          </Button>
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  section: {
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  title: {
    flex: 1,
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  count: {
    fontSize: typography.fontSize.sm,
  },
  text: {
    fontSize: typography.fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  note: {
    fontSize: 12,
    marginTop: spacing.xs,
  },
  // lineHeight in points: fontSize 13 x 1.4.
  hint: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: spacing.sm,
  },
  error: {
    fontSize: 12,
    marginBottom: spacing.sm,
  },
  button: {
    marginTop: spacing.sm,
  },
  input: {
    height: 48,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: typography.fontSize.base,
    marginBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  rowButton: {
    flex: 1,
  },
  codeList: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  code: {
    fontFamily: SYSTEM_MONO_FAMILY,
    fontSize: 17,
    lineHeight: 28,
    letterSpacing: 1,
  },
});

export default BackupCodesSection;
