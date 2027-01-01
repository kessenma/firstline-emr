// apps/mobile/src/components/admin/sections/passwordReset/PasswordResetView.tsx
// View for password reset functionality

import React, { useEffect, useRef, useState } from 'react';
import { clinicalDateOr } from '@firstline/shared/i18n';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { copySensitive } from '../../../../services/sensitiveClipboard';
import {
  Search,
  Key,
  Mail,
  Trash2,
  Copy,
  CheckCircle,
  AlertCircle,
  User,
  Calendar,
  MapPin,
  Briefcase,
  X,
  ShieldCheck,
  Languages,
} from 'lucide-react-native';
import {
  TWO_FACTOR_RESETS_OFF,
  TWO_FACTOR_RESET_NEEDS_SECOND_ADMIN,
  formatRecoveryCode,
  requestStatusLine,
} from '@firstline/shared/2fa';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { thrownText } from '../../../../utils/apiFailure';
import {
  spacing,
  typography,
  borderRadius,
  shadows,
} from '../../../../utils/theme';
import { usePasswordResetViewModel } from '../../../../viewModels/admin/usePasswordResetViewModel';
import { LoadingState, EmptyState } from '../../shared';
import { accountTypeWord } from '@firstline/shared/patient';
import { BottomSheet } from '../../../BottomSheet';
import { Button, buttonContentColor } from '../../../ui/Button';
import { CheckboxField } from '../../../form/CheckboxField';
import {
  NO_SECOND_STEP_HINT,
  RESET_CONFIRM_LABEL,
  RESET_GIVE_CODE_LINE,
  RESET_SELF_NOTE,
  approveExplanation,
  askExplanation,
  hasNoSecondStep,
  resetExplanation,
  signInLimitLine,
  twoFactorResetMode,
  twoFactorSummaryLines,
} from '../../../../utils/admin/twoFactorReset';
import { fontForWeight } from '../../../../theme/typography';

/** Local date and time for the two-factor lines. */
function formatDateTimeText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface PasswordResetViewProps {
  /** Open this person at once (a notification's link names them by email). */
  initialEmail?: string | null;
}

export const PasswordResetView: React.FC<PasswordResetViewProps> = ({ initialEmail = null }) => {
  const colors = useThemeColors();
  const {
    searchQuery,
    setSearchQuery,
    selectedUser,
    isSearching,
    isGeneratingLink,
    isSendingEmail,
    isClearingLinks,
    error,
    searchUser,
    generateResetLink,
    sendResetEmail,
    clearExpiredLinks,
    clearSelectedUser,
    isLinkExpired,
    twoFactor,
    isLoadingTwoFactor,
    twoFactorError,
    isResettingTwoFactor,
    twoFactorReset,
    resetTwoFactor,
    clearTwoFactorReset,
    resetRequests,
    askTwoFactorReset,
    decideTwoFactorReset,
    makeTwoFactorCode,
    clearSignInLock,
    isClearingSignInLock,
  } = usePasswordResetViewModel();

  // A notification's link (/admin?section=password-reset&email=...) opens that person once.
  const openedEmail = useRef<string | null>(null);
  useEffect(() => {
    const email = initialEmail?.trim();
    if (!email || openedEmail.current === email) return;
    openedEmail.current = email;
    void searchUser(email);
  }, [initialEmail, searchUser]);

  const limitLine = twoFactor
    ? signInLimitLine(twoFactor.signInLimit, (iso) => formatDateTimeText(iso))
    : null;

  // What the two-factor card offers, from the organization setting and any request.
  const resetMode = twoFactor ? twoFactorResetMode(twoFactor) : null;
  const personName = selectedUser
    ? `${selectedUser.firstName ?? ''} ${selectedUser.lastName ?? ''}`.trim()
    : '';

  const [linkCopied, setLinkCopied] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);

  const openResetConfirm = () => {
    setIdentityConfirmed(false);
    setConfirmOpen(true);
  };

  const closeResetConfirm = () => {
    setConfirmOpen(false);
    setIdentityConfirmed(false);
  };

  // Any administrator: reset at once. Two administrators: ask a second one.
  const handleResetTwoFactor = async () => {
    if (!identityConfirmed) return;
    const done = resetMode === 'ask' ? await askTwoFactorReset() : await resetTwoFactor();
    if (done) closeResetConfirm();
  };

  const handleApprove = async () => {
    if (await decideTwoFactorReset(true)) setApproveOpen(false);
  };

  const handleDecline = () => {
    Alert.alert('Decline the reset?', 'Nothing changes for this person.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Decline', style: 'destructive', onPress: () => decideTwoFactorReset(false) },
    ]);
  };

  const handleCopyCode = () => {
    if (!twoFactorReset) return;
    copySensitive(formatRecoveryCode(twoFactorReset.code));
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2000);
  };

  const handleSearch = () => {
    if (!searchQuery.trim()) {
      Alert.alert('Validation Error', 'Please enter an email address');
      return;
    }
    searchUser();
  };

  const handleGenerateLink = async () => {
    try {
      await generateResetLink();
      Alert.alert('Success', 'Password reset link generated successfully');
    } catch (err) {
      Alert.alert('Error', thrownText(err, 'Failed to generate reset link'));
    }
  };

  const handleSendEmail = async () => {
    Alert.alert('Send Reset Email', 'Send password reset email to this user?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send',
        onPress: async () => {
          try {
            await sendResetEmail();
            Alert.alert('Success', 'Password reset email sent successfully');
          } catch (err) {
            Alert.alert('Error', thrownText(err, 'Failed to send reset email'));
          }
        },
      },
    ]);
  };

  const handleClearExpiredLinks = async () => {
    Alert.alert(
      'Clear Expired Links',
      'Clear all expired password reset links from the system?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            try {
              const count = await clearExpiredLinks();
              Alert.alert('Success', `Cleared ${count} expired link(s)`);
            } catch (err) {
              Alert.alert('Error', thrownText(err, 'Failed to clear expired links'));
            }
          },
        },
      ],
    );
  };

  const handleCopyLink = () => {
    if (selectedUser?.resetLink) {
      copySensitive(selectedUser.resetLink);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    }
  };

  const formatDate = (date: string | Date | undefined) => {
    if (!date) return 'N/A';
    const d = new Date(date);
    return clinicalDateOr(d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }), d);
  };

  const formatDateTime = (date: string | Date | undefined) => {
    if (!date) return 'N/A';
    const d = new Date(date);
    return clinicalDateOr(d.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }), d, 'dateTime');
  };

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
    >
      {/* Two-factor resets waiting for a second administrator */}
      {resetRequests.length > 0 && (
        <View
          style={[styles.card, { backgroundColor: colors.surface }, shadows.sm]}
        >
          <Text style={[styles.twoFactorTitle, styles.waitingTitle, { color: colors.text }]}>
            Two-factor resets waiting
          </Text>
          {resetRequests.map((r) => (
            <View key={r.id} style={[styles.waitingRow, { borderColor: colors.border }]}>
              <Text style={[styles.twoFactorLine, { color: colors.text }]}>
                {`${r.user.name} (${r.user.email})`}
              </Text>
              <Text style={[styles.waitingLine, { color: colors.textSecondary }]}>
                {requestStatusLine(r, (iso) => formatDateTime(iso))}
              </Text>
              <Button
                variant="outline"
                onPress={() => searchUser(r.user.email)}
                style={styles.waitingButton}
              >
                Open
              </Button>
            </View>
          ))}
        </View>
      )}

      {/* Search Section */}
      <View
        style={[styles.card, { backgroundColor: colors.surface }, shadows.sm]}
      >
        <Text style={[styles.cardTitle, { color: colors.text }]}>
          Search User
        </Text>

        <View style={styles.searchContainer}>
          <TextInput
            style={[
              styles.searchInput,
              {
                backgroundColor: colors.backgroundSecondary,
                color: colors.text,
                borderColor: colors.border,
              },
            ]}
            placeholder="Enter user email..."
            placeholderTextColor={colors.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            keyboardType="email-address"
            autoCapitalize="none"
            onSubmitEditing={handleSearch}
          />

          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => {
                setSearchQuery('');
                clearSelectedUser();
              }}
              style={styles.clearButton}
            >
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          onPress={handleSearch}
          disabled={isSearching || !searchQuery.trim()}
          style={[
            styles.button,
            styles.primaryButton,
            {
              backgroundColor: colors.primary,
              opacity: isSearching || !searchQuery.trim() ? 0.5 : 1,
            },
          ]}
        >
          <Search size={18} color={colors.primaryForeground} />
          <Text style={[styles.buttonText, styles.primaryButtonText, { color: colors.primaryForeground }]}>
            {isSearching ? 'Searching...' : 'Search'}
          </Text>
        </TouchableOpacity>

        {error && !selectedUser && (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: colors.error + '15' },
            ]}
          >
            <AlertCircle size={16} color={colors.error} />
            <Text style={[styles.errorText, { color: colors.error }]}>
              {error.message}
            </Text>
          </View>
        )}
      </View>

      {/* Loading State */}
      {isSearching && <LoadingState message="Searching for user..." />}

      {/* User Details Section */}
      {selectedUser && !isSearching && (
        <View
          style={[styles.card, { backgroundColor: colors.surface }, shadows.sm]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              User Details
            </Text>
            <TouchableOpacity onPress={clearSelectedUser}>
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Avatar */}
          <View style={styles.avatarContainer}>
            <View
              style={[
                styles.avatar,
                { backgroundColor: colors.primary + '20' },
              ]}
            >
              <User size={32} color={colors.primary} />
            </View>
            <Text style={[styles.userName, { color: colors.text }]}>
              {selectedUser.firstName} {selectedUser.lastName}
            </Text>
          </View>

          {/* User Info */}
          <View style={styles.infoGrid}>
            <View style={styles.infoRow}>
              <Mail size={16} color={colors.textSecondary} />
              <View style={styles.infoContent}>
                <Text
                  style={[styles.infoLabel, { color: colors.textSecondary }]}
                >
                  Email
                </Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>
                  {selectedUser.email}
                </Text>
              </View>
            </View>

            <View style={styles.infoRow}>
              <Briefcase size={16} color={colors.textSecondary} />
              <View style={styles.infoContent}>
                <Text
                  style={[styles.infoLabel, { color: colors.textSecondary }]}
                >
                  Account Type
                </Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>
                  {accountTypeWord(selectedUser.accountType)}
                </Text>
              </View>
            </View>

            {selectedUser.country && (
              <View style={styles.infoRow}>
                <MapPin size={16} color={colors.textSecondary} />
                <View style={styles.infoContent}>
                  <Text
                    style={[styles.infoLabel, { color: colors.textSecondary }]}
                  >
                    Country
                  </Text>
                  <Text style={[styles.infoValue, { color: colors.text }]}>
                    {selectedUser.country}
                  </Text>
                </View>
              </View>
            )}

            {selectedUser.language && (
              <View style={styles.infoRow}>
                <Languages size={16} color={colors.textSecondary} />
                <View style={styles.infoContent}>
                  <Text
                    style={[styles.infoLabel, { color: colors.textSecondary }]}
                  >
                    Language
                  </Text>
                  <Text style={[styles.infoValue, { color: colors.text }]}>
                    {selectedUser.language}
                  </Text>
                </View>
              </View>
            )}

            {selectedUser.doctorSpecialty &&
              selectedUser.doctorSpecialty.length > 0 && (
                <View style={styles.infoRow}>
                  <Briefcase size={16} color={colors.textSecondary} />
                  <View style={styles.infoContent}>
                    <Text
                      style={[
                        styles.infoLabel,
                        { color: colors.textSecondary },
                      ]}
                    >
                      Specialty
                    </Text>
                    <Text style={[styles.infoValue, { color: colors.text }]}>
                      {selectedUser.doctorSpecialty.join(', ')}
                    </Text>
                  </View>
                </View>
              )}

            {selectedUser.approvalDate && (
              <View style={styles.infoRow}>
                <Calendar size={16} color={colors.textSecondary} />
                <View style={styles.infoContent}>
                  <Text
                    style={[styles.infoLabel, { color: colors.textSecondary }]}
                  >
                    Approval Date
                  </Text>
                  <Text style={[styles.infoValue, { color: colors.text }]}>
                    {formatDate(selectedUser.approvalDate)}
                  </Text>
                </View>
              </View>
            )}

            <View style={styles.infoRow}>
              <Key size={16} color={colors.textSecondary} />
              <View style={styles.infoContent}>
                <Text
                  style={[styles.infoLabel, { color: colors.textSecondary }]}
                >
                  Password Resets
                </Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>
                  {selectedUser.passwordResetCount || 0}
                </Text>
              </View>
            </View>
          </View>

          {/* Reset Link Section */}
          {selectedUser.resetLink ? (
            <View style={styles.resetLinkSection}>
              <View
                style={[
                  styles.linkContainer,
                  { backgroundColor: colors.backgroundSecondary },
                ]}
              >
                <Text
                  style={[styles.linkLabel, { color: colors.textSecondary }]}
                >
                  Reset Link:
                </Text>
                <Text
                  style={[styles.linkText, { color: colors.primary }]}
                  numberOfLines={2}
                  ellipsizeMode="middle"
                >
                  {selectedUser.resetLink}
                </Text>
                <TouchableOpacity
                  onPress={handleCopyLink}
                  style={[
                    styles.copyButton,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  {linkCopied ? (
                    <CheckCircle size={16} color={colors.primaryForeground} />
                  ) : (
                    <Copy size={16} color={colors.primaryForeground} />
                  )}
                  <Text style={[styles.copyButtonText, { color: colors.textInverse }]}>
                    {linkCopied ? 'Copied!' : 'Copy'}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text
                style={[styles.expiryText, { color: colors.textSecondary }]}
              >
                Expires: {formatDateTime(selectedUser.resetLinkExpiration)}
              </Text>

              {isLinkExpired && (
                <View
                  style={[
                    styles.warningBanner,
                    { backgroundColor: colors.error + '15' },
                  ]}
                >
                  <AlertCircle size={16} color={colors.error} />
                  <Text style={[styles.warningText, { color: colors.error }]}>
                    This link has expired. Please generate a new one.
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <TouchableOpacity
              onPress={handleGenerateLink}
              disabled={isGeneratingLink}
              style={[
                styles.button,
                styles.primaryButton,
                {
                  backgroundColor: colors.primary,
                  opacity: isGeneratingLink ? 0.5 : 1,
                },
              ]}
            >
              <Key size={18} color={colors.primaryForeground} />
              <Text style={[styles.buttonText, styles.primaryButtonText, { color: colors.primaryForeground }]}>
                {isGeneratingLink ? 'Generating...' : 'Generate Reset Link'}
              </Text>
            </TouchableOpacity>
          )}

          {/* Send Email Button */}
          <TouchableOpacity
            onPress={handleSendEmail}
            disabled={isSendingEmail}
            style={[
              styles.button,
              styles.secondaryButton,
              {
                backgroundColor: colors.backgroundSecondary,
                opacity: isSendingEmail ? 0.5 : 1,
              },
            ]}
          >
            <Mail size={18} color={colors.primary} />
            <Text style={[styles.buttonText, { color: colors.primary }]}>
              {isSendingEmail ? 'Sending...' : 'Send Password Reset Email'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Two-factor sign-in of the person found */}
      {selectedUser && !isSearching && (
        <View
          style={[styles.card, { backgroundColor: colors.surface }, shadows.sm]}
        >
          <View style={styles.twoFactorHeader}>
            <ShieldCheck size={20} color={colors.primary} />
            <Text style={[styles.twoFactorTitle, { color: colors.text }]}>
              Two-factor sign-in
            </Text>
          </View>

          {isLoadingTwoFactor && !twoFactor ? (
            <ActivityIndicator color={colors.primary} style={styles.twoFactorSpinner} />
          ) : null}

          {twoFactor &&
            twoFactorSummaryLines(twoFactor, (iso) => formatDateTime(iso)).map((line) => (
              <Text key={line} style={[styles.twoFactorLine, { color: colors.text }]}>
                {line}
              </Text>
            ))}

          {resetMode === 'off' ? (
            <Text style={[styles.policyLine, { color: colors.text }]}>{TWO_FACTOR_RESETS_OFF}</Text>
          ) : null}

          {/* Wrong password and code tries in a row, with a button that clears a wait or lock */}
          {limitLine ? (
            <View style={styles.limitBox} testID="sign-in-limit">
              <Text style={[styles.policyLine, { color: colors.text }]}>{limitLine}</Text>
              <Button
                variant="outline"
                size="sm"
                onPress={() => void clearSignInLock()}
                loading={isClearingSignInLock}
                disabled={isClearingSignInLock}
                style={styles.limitButton}
              >
                Clear sign-in lock
              </Button>
            </View>
          ) : null}

          {twoFactor?.policy === 'two_admins' && twoFactor.request && !twoFactorReset ? (
            <Text style={[styles.policyLine, { color: colors.text }]}>
              {requestStatusLine(twoFactor.request, (iso) => formatDateTime(iso))}
            </Text>
          ) : null}

          {twoFactorError && !confirmOpen && !approveOpen ? (
            <View
              style={[styles.errorBanner, { backgroundColor: colors.error + '15' }]}
            >
              <AlertCircle size={16} color={colors.error} />
              <Text style={[styles.errorText, { color: colors.error }]}>
                {twoFactorError}
              </Text>
            </View>
          ) : null}

          {twoFactorReset && (
            <View
              style={[styles.codeBox, { backgroundColor: colors.backgroundSecondary }]}
            >
              <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>
                Temporary code
              </Text>
              <Text
                style={[styles.codeText, { color: colors.text }]}
                selectable
                accessibilityLabel={`Temporary code ${formatRecoveryCode(twoFactorReset.code).split('').join(' ')}`}
              >
                {formatRecoveryCode(twoFactorReset.code)}
              </Text>
              <Text style={[styles.codeNote, { color: colors.textSecondary }]}>
                Works until {formatDateTime(twoFactorReset.expiresAt)}
              </Text>
              <Text style={[styles.codeNote, { color: colors.text }]}>
                {RESET_GIVE_CODE_LINE}
              </Text>
              <View style={styles.codeButtons}>
                <Button variant="outline" onPress={handleCopyCode} style={styles.codeButton}>
                  {codeCopied ? 'Copied' : 'Copy'}
                </Button>
                <Button variant="ghost" onPress={clearTwoFactorReset} style={styles.codeButton}>
                  Done
                </Button>
              </View>
            </View>
          )}

          {twoFactor && !twoFactorReset && resetMode === 'self' ? (
            <Text style={[styles.codeNote, { color: colors.textSecondary }]}>
              {RESET_SELF_NOTE}
            </Text>
          ) : null}

          {twoFactor && !twoFactorReset && (resetMode === 'reset' || resetMode === 'ask') ? (
            <>
              <Button
                variant="destructive"
                onPress={openResetConfirm}
                disabled={isResettingTwoFactor}
                style={styles.resetButton}
              >
                {resetMode === 'ask' ? 'Ask to reset two-factor sign-in' : 'Reset two-factor sign-in'}
              </Button>
              {resetMode === 'ask' ? (
                <Text style={[styles.codeNote, { color: colors.textSecondary }]}>
                  {TWO_FACTOR_RESET_NEEDS_SECOND_ADMIN}
                </Text>
              ) : null}
              {hasNoSecondStep(twoFactor) ? (
                <Text style={[styles.codeNote, { color: colors.textSecondary }]}>
                  {NO_SECOND_STEP_HINT}
                </Text>
              ) : null}
            </>
          ) : null}

          {twoFactor && !twoFactorReset && resetMode === 'decide' ? (
            <View style={styles.codeButtons}>
              <Button
                variant="outline"
                onPress={handleDecline}
                disabled={isResettingTwoFactor}
                style={styles.codeButton}
              >
                Decline
              </Button>
              <Button
                variant="destructive"
                onPress={() => setApproveOpen(true)}
                disabled={isResettingTwoFactor}
                style={styles.codeButton}
              >
                Approve reset
              </Button>
            </View>
          ) : null}

          {twoFactor && !twoFactorReset && resetMode === 'makeCode' ? (
            <Button
              variant="default"
              onPress={makeTwoFactorCode}
              disabled={isResettingTwoFactor}
              style={styles.resetButton}
            >
              {isResettingTwoFactor ? (
                <ActivityIndicator
                  size="small"
                  color={buttonContentColor('default', colors, true)}
                />
              ) : (
                'Make temporary code'
              )}
            </Button>
          ) : null}
        </View>
      )}

      {/* Maintenance Section */}
      <View
        style={[styles.card, { backgroundColor: colors.surface }, shadows.sm]}
      >
        <Text style={[styles.cardTitle, { color: colors.text }]}>
          Maintenance
        </Text>

        <TouchableOpacity
          onPress={handleClearExpiredLinks}
          disabled={isClearingLinks}
          style={[
            styles.button,
            styles.dangerButton,
            {
              backgroundColor: colors.error + '15',
              opacity: isClearingLinks ? 0.5 : 1,
            },
          ]}
        >
          <Trash2 size={18} color={colors.error} />
          <Text style={[styles.buttonText, { color: colors.error }]}>
            {isClearingLinks ? 'Clearing...' : 'Clear Expired Links'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Empty State */}
      {!selectedUser && !isSearching && !error && searchQuery.length === 0 && (
        <EmptyState
          icon={Key}
          title="Password & 2FA Reset"
          message="Search for someone by email to reset their password or two-factor sign-in"
        />
      )}

      <BottomSheet
        visible={confirmOpen}
        onClose={closeResetConfirm}
        title={resetMode === 'ask' ? 'Ask for a reset?' : 'Reset two-factor?'}
        snapPoint={70}
        showHandle
        showCloseButton
      >
        <Text style={[styles.confirmText, { color: colors.text }]}>
          {resetMode === 'ask' ? askExplanation(personName) : resetExplanation(personName)}
        </Text>
        <CheckboxField
          label={RESET_CONFIRM_LABEL}
          value={identityConfirmed}
          onValueChange={setIdentityConfirmed}
          disabled={isResettingTwoFactor}
        />
        {twoFactorError && confirmOpen ? (
          <Text style={[styles.errorText, styles.confirmError, { color: colors.error }]}>
            {twoFactorError}
          </Text>
        ) : null}
        <View style={styles.codeButtons}>
          <Button
            variant="outline"
            onPress={closeResetConfirm}
            disabled={isResettingTwoFactor}
            style={styles.codeButton}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onPress={handleResetTwoFactor}
            disabled={!identityConfirmed || isResettingTwoFactor}
            style={styles.codeButton}
          >
            {isResettingTwoFactor ? (
              <ActivityIndicator
                size="small"
                color={buttonContentColor('destructive', colors, true)}
              />
            ) : resetMode === 'ask' ? (
              'Ask'
            ) : (
              'Reset'
            )}
          </Button>
        </View>
      </BottomSheet>

      <BottomSheet
        visible={approveOpen}
        onClose={() => setApproveOpen(false)}
        title="Approve the reset?"
        snapPoint={60}
        showHandle
        showCloseButton
      >
        <Text style={[styles.confirmText, { color: colors.text }]}>
          {approveExplanation(twoFactor?.request?.requestedBy?.name)}
        </Text>
        {twoFactorError && approveOpen ? (
          <Text style={[styles.errorText, styles.confirmError, { color: colors.error }]}>
            {twoFactorError}
          </Text>
        ) : null}
        <View style={styles.codeButtons}>
          <Button
            variant="outline"
            onPress={() => setApproveOpen(false)}
            disabled={isResettingTwoFactor}
            style={styles.codeButton}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onPress={handleApprove}
            disabled={isResettingTwoFactor}
            style={styles.codeButton}
          >
            {isResettingTwoFactor ? (
              <ActivityIndicator
                size="small"
                color={buttonContentColor('destructive', colors, true)}
              />
            ) : (
              'Approve'
            )}
          </Button>
        </View>
      </BottomSheet>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: spacing.base,
    paddingBottom: spacing.xxxl,
  },
  card: {
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  cardTitle: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
    marginBottom: spacing.md,
  },
  searchContainer: {
    position: 'relative',
    marginBottom: spacing.md,
  },
  searchInput: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    paddingRight: spacing.xxxl,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    fontSize: typography.fontSize.base,
  },
  clearButton: {
    position: 'absolute',
    right: spacing.md,
    top: '50%',
    transform: [{ translateY: -10 }],
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.md,
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  primaryButton: {},
  secondaryButton: {},
  dangerButton: {},
  buttonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  primaryButtonText: {},
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginTop: spacing.md,
  },
  errorText: {
    fontSize: typography.fontSize.sm,
    flex: 1,
  },
  avatarContainer: {
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: borderRadius.full,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  userName: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
  },
  infoGrid: {
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  infoContent: {
    flex: 1,
  },
  infoLabel: {
    fontSize: typography.fontSize.xs,
    marginBottom: 2,
  },
  infoValue: {
    fontSize: typography.fontSize.base,
  },
  resetLinkSection: {
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  linkContainer: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.sm,
  },
  linkLabel: {
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.xs,
  },
  linkText: {
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.md,
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    gap: spacing.xs,
  },
  copyButtonText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },
  expiryText: {
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.sm,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: borderRadius.md,
  },
  warningText: {
    fontSize: typography.fontSize.sm,
    flex: 1,
  },
  twoFactorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  twoFactorTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
  },
  twoFactorSpinner: {
    marginVertical: spacing.md,
  },
  twoFactorLine: {
    fontSize: typography.fontSize.base,
    lineHeight: 24,
  },
  resetButton: {
    marginTop: spacing.md,
  },
  policyLine: {
    fontSize: typography.fontSize.sm,
    lineHeight: typography.fontSize.sm * 1.5,
    marginTop: spacing.md,
  },
  limitBox: {
    gap: spacing.xs,
  },
  limitButton: {
    alignSelf: 'flex-start',
  },
  waitingTitle: {
    marginBottom: spacing.sm,
  },
  waitingRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
    marginTop: spacing.sm,
  },
  waitingLine: {
    fontSize: typography.fontSize.sm,
    lineHeight: typography.fontSize.sm * 1.5,
  },
  waitingButton: {
    marginTop: spacing.sm,
    alignSelf: 'flex-start',
  },
  codeBox: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    alignItems: 'center',
  },
  codeText: {
    fontSize: 32,
    letterSpacing: 2,
    ...fontForWeight('mono', 700),
    marginVertical: spacing.sm,
  },
  codeNote: {
    fontSize: typography.fontSize.sm,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  codeButtons: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
    alignSelf: 'stretch',
  },
  codeButton: {
    flex: 1,
  },
  confirmText: {
    fontSize: typography.fontSize.base,
    lineHeight: 22,
    marginBottom: spacing.lg,
  },
  confirmError: {
    marginTop: spacing.sm,
  },
});
