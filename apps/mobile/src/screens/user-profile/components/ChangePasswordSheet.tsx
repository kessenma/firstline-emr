// apps/mobile/src/screens/user-profile/components/ChangePasswordSheet.tsx
// Signed-in password change: current password, then the new one twice (same
// rule as Forgot Password). The server signs the account out of its other
// phones and browsers; this phone gets a new session token and stays signed in.

import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react-native';
import { BottomSheet } from '../../../components/BottomSheet';
import { Button } from '../../../components/ui/Button';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { getApiUrl } from '../../../config';
import { TokenStorage } from '../../../services/TokenStorage';
import { storageUtils } from '../../../utils/storage';
import { requestPasswordChange } from '../../../utils/changePassword';
import { NEW_PASSWORD_RULE, changePasswordFormProblem } from '@firstline/shared/user';

interface ChangePasswordSheetProps {
  visible: boolean;
  onClose: () => void;
}

const EMPTY = { currentPassword: '', newPassword: '', confirmPassword: '' };

/** Keep this phone signed in with the session token the change returned. */
function keepThisPhoneSignedIn(authToken: string) {
  TokenStorage.setAuthToken(authToken);
  const stored = storageUtils.getUser();
  if (stored) storageUtils.setUser({ ...stored, token: authToken });
}

export const ChangePasswordSheet: React.FC<ChangePasswordSheetProps> = ({ visible, onClose }) => {
  const colors = useThemeColors();
  const [fields, setFields] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const set = (key: keyof typeof EMPTY) => (value: string) => {
    setFields((f) => ({ ...f, [key]: value }));
    setError('');
  };

  const close = () => {
    setFields(EMPTY);
    setError('');
    setDone('');
    setShow(false);
    onClose();
  };

  const submit = async () => {
    const problem = changePasswordFormProblem(fields);
    if (problem) {
      setError(problem);
      return;
    }
    const token = TokenStorage.getAuthToken();
    if (!token) {
      setError('Your session has ended. Sign in again, then try once more.');
      return;
    }
    setBusy(true);
    setError('');
    const result = await requestPasswordChange(getApiUrl(), token, {
      currentPassword: fields.currentPassword,
      newPassword: fields.newPassword,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (result.authToken) keepThisPhoneSignedIn(result.authToken);
    setFields(EMPTY);
    setDone(
      result.authToken
        ? `${result.message} This phone stays signed in.`
        : `${result.message} Sign in again on this phone with the new password.`,
    );
  };

  const inputStyle = [
    styles.input,
    { color: colors.text, borderColor: colors.borderDark, backgroundColor: colors.surfaceSecondary },
  ];

  const field = (
    label: string,
    key: keyof typeof EMPTY,
    contentType: 'password' | 'newPassword',
    hint?: string,
  ) => (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <TextInput
        style={inputStyle}
        value={fields[key]}
        onChangeText={set(key)}
        secureTextEntry={!show}
        textContentType={contentType}
        autoComplete={contentType === 'password' ? 'current-password' : 'new-password'}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
        accessibilityLabel={label}
      />
      {hint ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{hint}</Text> : null}
    </View>
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={close}
      title="Change password"
      snapPoint={85}
      showHandle
      showCloseButton
    >
      <View style={styles.content}>
        {done ? (
          <View style={styles.done} accessibilityLiveRegion="polite">
            <CheckCircle2 size={36} color={colors.success} />
            <Text style={[styles.doneText, { color: colors.text }]}>{done}</Text>
            <Button variant="outline" onPress={close}>
              Close
            </Button>
          </View>
        ) : (
          <>
            <Text style={[styles.intro, { color: colors.textSecondary }]}>
              Changing it signs you out of your other phones and browsers.
            </Text>
            {field('Current password', 'currentPassword', 'password')}
            {field('New password', 'newPassword', 'newPassword', NEW_PASSWORD_RULE)}
            {field('New password again', 'confirmPassword', 'newPassword')}

            <TouchableOpacity
              style={styles.showToggle}
              onPress={() => setShow((s) => !s)}
              accessibilityRole="button"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              {show ? (
                <EyeOff size={18} color={colors.textSecondary} />
              ) : (
                <Eye size={18} color={colors.textSecondary} />
              )}
              <Text style={[styles.showText, { color: colors.textSecondary }]}>
                {show ? 'Hide passwords' : 'Show passwords'}
              </Text>
            </TouchableOpacity>

            {error ? (
              <Text style={[styles.error, { color: colors.error }]} accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}

            <Button variant="default" size="lg" onPress={submit} disabled={busy}>
              {busy ? (
                <ActivityIndicator color="#FFF9F4" />
              ) : (
                'Change password'
              )}
            </Button>
          </>
        )}
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  intro: {
    fontSize: typography.fontSize.sm,
    lineHeight: 20,
  },
  field: {
    gap: spacing.xs,
  },
  label: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.base,
    fontSize: typography.fontSize.base,
  },
  hint: {
    fontSize: typography.fontSize.xs,
  },
  showToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'flex-start',
    minHeight: 44,
  },
  showText: {
    fontSize: typography.fontSize.sm,
  },
  error: {
    fontSize: typography.fontSize.sm,
  },
  done: {
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.lg,
  },
  doneText: {
    fontSize: typography.fontSize.base,
    textAlign: 'center',
    lineHeight: 22,
  },
});
