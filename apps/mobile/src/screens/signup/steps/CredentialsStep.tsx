import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Switch,
  Platform,
} from 'react-native';
import { Eye, EyeOff, Fingerprint } from 'lucide-react-native';
import { useSignupContext } from '../SignupContext';
import { palette } from '../../../utils/colors';
import { signInGround as ground } from '../../../theme/signInGround';
import { usePasskey } from '../../../hooks/usePasskey';
import { typeStyles, fontForWeight } from '../../../theme/typography';
import { T } from '@firstline/shared/i18n/react';

interface CredentialsStepProps {
  onOpenTerms: () => void;
}

export const CredentialsStep: React.FC<CredentialsStepProps> = ({ onOpenTerms }) => {
  const { formData, updateFormData, emailExists } = useSignupContext();
  const { isSupported: passkeySupported } = usePasskey();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const isEmailValid = formData.email.length === 0 || emailRegex.test(formData.email);
  const passwordTooShort = formData.password.length > 0 && formData.password.length < 8;
  const passwordsMismatch =
    formData.confirmPassword.length > 0 &&
    formData.password !== formData.confirmPassword;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Create Your Account</Text>

      {/* Email */}
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Email</Text>
        <TextInput
          style={[
            styles.input,
            (!isEmailValid || emailExists) && styles.inputError,
          ]}
          placeholder="name@example.com"
          placeholderTextColor="rgba(255,255,255,0.3)"
          value={formData.email}
          onChangeText={(text) => updateFormData({ email: text.toLowerCase() })}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
        {!isEmailValid && (
          <Text style={styles.errorText}>Please enter a valid email</Text>
        )}
        {emailExists && (
          <Text style={styles.errorText}>
            This email already has an account. Please sign in instead.
          </Text>
        )}
      </View>

      {/* Password */}
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Password</Text>
        <View style={styles.passwordContainer}>
          <TextInput
            style={[styles.input, styles.passwordInput, passwordTooShort && styles.inputError]}
            placeholder="At least 8 characters"
            placeholderTextColor="rgba(255,255,255,0.3)"
            value={formData.password}
            onChangeText={(text) => updateFormData({ password: text })}
            secureTextEntry={!showPassword}
            autoComplete="new-password"
          />
          <TouchableOpacity
            style={styles.eyeButton}
            onPress={() => setShowPassword(!showPassword)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            {showPassword ? (
              <EyeOff size={20} color={ground.accent} />
            ) : (
              <Eye size={20} color={ground.accent} />
            )}
          </TouchableOpacity>
        </View>
        {passwordTooShort && (
          <Text style={styles.errorText}>Password must be at least 8 characters</Text>
        )}
      </View>

      {/* Confirm Password */}
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Confirm Password</Text>
        <View style={styles.passwordContainer}>
          <TextInput
            style={[styles.input, styles.passwordInput, passwordsMismatch && styles.inputError]}
            placeholder="Re-enter your password"
            placeholderTextColor="rgba(255,255,255,0.3)"
            value={formData.confirmPassword}
            onChangeText={(text) => updateFormData({ confirmPassword: text })}
            secureTextEntry={!showConfirm}
            autoComplete="new-password"
          />
          <TouchableOpacity
            style={styles.eyeButton}
            onPress={() => setShowConfirm(!showConfirm)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            {showConfirm ? (
              <EyeOff size={20} color={ground.accent} />
            ) : (
              <Eye size={20} color={ground.accent} />
            )}
          </TouchableOpacity>
        </View>
        {passwordsMismatch && (
          <Text style={styles.errorText}>Passwords do not match</Text>
        )}
      </View>

      {/* Terms Agreement */}
      <TouchableOpacity
        style={styles.termsRow}
        onPress={() => updateFormData({ agreedToTerms: !formData.agreedToTerms })}
        activeOpacity={0.7}
      >
        <View
          style={[
            styles.checkbox,
            formData.agreedToTerms && styles.checkboxChecked,
          ]}
        >
          {formData.agreedToTerms && <Text style={styles.checkmark}>✓</Text>}
        </View>
        <Text style={styles.termsText}>
          <T>I agree to the{' '}
          <Text style={styles.termsLink} onPress={onOpenTerms}>
            Terms of Service and Privacy Policy
          </Text></T>
        </Text>
      </TouchableOpacity>

      {/* Passkey Toggle */}
      {passkeySupported && (
        <View style={[styles.passkeyContainer, formData.passkeyEnabled && styles.passkeyContainerActive]}>
          <View style={styles.passkeyRow}>
            <View style={styles.passkeyInfo}>
              <Fingerprint
                size={20}
                color={formData.passkeyEnabled ? ground.accent : 'rgba(255,255,255,0.5)'}
              />
              <View style={styles.passkeyTextContainer}>
                <Text style={styles.passkeyLabel}>Enable Passkey Login</Text>
                <Text style={styles.passkeyDescription}>
                  Use Face ID, Touch ID, or fingerprint
                </Text>
              </View>
            </View>
            <Switch
              value={formData.passkeyEnabled}
              onValueChange={(val) => updateFormData({ passkeyEnabled: val })}
              trackColor={{
                false: 'rgba(255,255,255,0.15)',
                true: ground.switchOn,
              }}
              thumbColor={Platform.OS === 'android' ? ground.text : undefined}
            />
          </View>
          {formData.passkeyEnabled && (
            <Text style={styles.passkeyNote}>
              You'll be prompted to set up your passkey after your account is created.
            </Text>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  title: {
    ...typeStyles.pageTitle,
    color: ground.text,
    marginBottom: 24,
    textAlign: 'center',
  },
  fieldGroup: {
    marginBottom: 20,
  },
  label: {
    ...typeStyles.label,
    color: 'rgba(255,255,255,0.85)',
    marginBottom: 8,
  },
  input: {
    ...typeStyles.reading,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 16,
    color: ground.text,
  },
  inputError: {
    borderColor: palette.red[400],
  },
  passwordContainer: {
    position: 'relative',
  },
  passwordInput: {
    paddingRight: 52,
  },
  eyeButton: {
    position: 'absolute',
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 44,
    minHeight: 44,
  },
  errorText: {
    ...typeStyles.caption,
    color: palette.red[400],
    marginTop: 4,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    paddingRight: 16,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: ground.fill,
    borderColor: ground.fill,
  },
  checkmark: {
    ...typeStyles.bodyStrong,
    color: ground.fillForeground,
  },
  termsText: {
    ...typeStyles.body,
    flex: 1,
    color: 'rgba(255,255,255,0.7)',
  },
  termsLink: {
    ...fontForWeight('sans', 600),
    color: ground.accent,
  },
  passkeyContainer: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    padding: 14,
  },
  passkeyContainerActive: {
    borderColor: ground.accent + '50',
    backgroundColor: ground.accentWash,
  },
  passkeyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  passkeyInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  passkeyTextContainer: {
    flex: 1,
  },
  passkeyLabel: {
    ...typeStyles.label,
    color: 'rgba(255,255,255,0.85)',
  },
  passkeyDescription: {
    ...typeStyles.caption,
    color: 'rgba(255,255,255,0.5)',
    marginTop: 1,
  },
  passkeyNote: {
    ...typeStyles.caption,
    color: ground.accent,
    marginTop: 10,
    paddingLeft: 30,
  },
});
