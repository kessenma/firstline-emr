// components/admin/sections/verifyAuthMigration/VerifyAuthMigrationView.tsx
// Admin › Verify Auth Migration on the phone (admin-parity M5a): the read-only health
// snapshot, and the 2FA code and Zitadel checks run here in the app, as on the web tool.
// The passkey check opens in the SYSTEM browser: passkeys don't work inside the app for this
// test, so it is handed to the browser (the same page the web shows).
import React, { useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Linking,
  StyleSheet,
  TextInput,
} from 'react-native';
import { ShieldCheck, ExternalLink, Check, X, KeyRound, Server, WifiOff, AlertCircle } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { getBaseUrl } from '../../../../config';
import { typeStyles } from '../../../../theme/typography';
import { checkStateWord } from '../../../../utils/admin/verifyAuth';
import { useVerifyAuthViewModel, type CheckOutcome } from '../../../../viewModels/admin/useVerifyAuthViewModel';
import { Button } from '../../../ui/Button';

export function VerifyAuthMigrationView() {
  const colors = useThemeColors();
  const vm = useVerifyAuthViewModel();
  const { status, loading, error, offline } = vm;

  const openVerifier = useCallback(() => {
    Linking.openURL(`${getBaseUrl()}/verify-auth`).catch(() => {});
  }, []);

  const Row = ({ label, ok, detail }: { label: string; ok: boolean; detail?: string }) => (
    <View style={styles.row} accessible accessibilityLabel={`${label}${detail ? `, ${detail}` : ''} (${ok ? 'passed' : 'failed'})`}>
      {ok ? <Check size={16} color={colors.success} /> : <X size={16} color={colors.error} />}
      <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
      {detail ? <Text style={[styles.rowDetail, { color: colors.textSecondary }]}>{detail}</Text> : null}
    </View>
  );

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={vm.fetchStatus} tintColor={colors.primary} />}
    >
      <View style={styles.header}>
        <ShieldCheck size={22} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Verify Auth Migration</Text>
      </View>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        Confirm passkeys, 2FA, and Zitadel came across after a server move.
      </Text>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {loading && !status ? (
          <ActivityIndicator color={colors.primary} />
        ) : error && !status ? (
          <View style={styles.row} accessibilityRole="alert">
            {offline ? <WifiOff size={16} color={colors.error} /> : <AlertCircle size={16} color={colors.error} />}
            <Text style={[styles.rowLabel, { color: colors.error }]}>{offline ? `No connection. ${error}` : error}</Text>
          </View>
        ) : status ? (
          <>
            <Row label={`Passkeys in database: ${status.passkeyCount}`} ok={status.passkeyCount > 0} />
            <Row label={`2FA (TOTP) secrets: ${status.totpCount}`} ok={status.totpCount > 0} />
            <Row label="Zitadel masterkey set on server" ok={status.masterkeySet} />
            <Row label="TOTP encryption key set on server" ok={status.totpKeySet} />
            <Row label="Zitadel reachable" ok={status.zitadelReachable} detail={status.zitadelDomain} />
            <Text style={[styles.note, { color: colors.textSecondary }]}>WebAuthn RP-ID: {status.webauthnRpId}</Text>
          </>
        ) : null}
      </View>

      {/* 2FA code check, in the app */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <CheckHeader icon={KeyRound} title="2FA (TOTP)" outcome={vm.totp} />
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Enter an account that has 2FA and a current code from its authenticator app. Proves the
          server can still decrypt the stored secret.
        </Text>
        <TextInput
          value={vm.email}
          onChangeText={vm.setEmail}
          placeholder="you@example.com"
          placeholderTextColor={colors.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="username"
          accessibilityLabel="Account email"
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
        />
        <TextInput
          value={vm.code}
          onChangeText={vm.setCode}
          placeholder="123456"
          placeholderTextColor={colors.placeholder}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          maxLength={6}
          accessibilityLabel="Six-digit code"
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
        />
        <Button onPress={() => void vm.runTotp()} disabled={!vm.canRunTotp} loading={vm.totp.state === 'running'}>
          Check code
        </Button>
        <CheckMessage outcome={vm.totp} />
      </View>

      {/* Zitadel check, in the app */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <CheckHeader icon={Server} title="Zitadel" outcome={vm.zitadel} />
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Checks Zitadel answers and issues tokens for this server's domain.
        </Text>
        <Button variant="outline" onPress={() => void vm.runZitadel()} loading={vm.zitadel.state === 'running'}>
          Check Zitadel
        </Button>
        <CheckMessage outcome={vm.zitadel} />
      </View>

      {/* Passkey check, in the system browser */}
      <TouchableOpacity
        style={[styles.button, { backgroundColor: colors.primary }]}
        onPress={openVerifier}
        activeOpacity={0.8}
        accessibilityRole="link"
      >
        <ExternalLink size={18} color={colors.primaryForeground} />
        <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>Test a passkey in the browser</Text>
      </TouchableOpacity>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        The passkey test opens in your system browser, where passkeys work.
      </Text>
    </ScrollView>
  );
}

function CheckHeader({
  icon: Icon,
  title,
  outcome,
}: {
  icon: React.ComponentType<{ size?: number; color?: string }>;
  title: string;
  outcome: CheckOutcome;
}) {
  const colors = useThemeColors();
  const color =
    outcome.state === 'ok' ? colors.success : outcome.state === 'fail' ? colors.error : colors.textSecondary;
  return (
    <View style={styles.row}>
      <Icon size={18} color={colors.primary} />
      <Text style={[styles.checkTitle, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.stateWord, { color }]}>{checkStateWord(outcome.state)}</Text>
    </View>
  );
}

function CheckMessage({ outcome }: { outcome: CheckOutcome }) {
  const colors = useThemeColors();
  if (!outcome.message) return null;
  const ok = outcome.state === 'ok';
  return (
    <View
      style={[styles.message, { backgroundColor: ok ? colors.success + '15' : colors.error + '15' }]}
      accessibilityLiveRegion="polite"
    >
      {ok ? <Check size={16} color={colors.success} /> : <X size={16} color={colors.error} />}
      <Text style={[styles.rowLabel, { color: colors.text }]}>{outcome.message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: typeStyles.sectionTitle,
  subtitle: typeStyles.caption,
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowLabel: { ...typeStyles.body, flexShrink: 1 },
  rowDetail: { ...typeStyles.caption, marginLeft: 'auto' },
  checkTitle: { ...typeStyles.bodyStrong, flex: 1 },
  stateWord: typeStyles.label,
  note: typeStyles.caption,
  input: { ...typeStyles.body, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 44 },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10, borderRadius: 10 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
  },
  buttonText: typeStyles.buttonMd,
});
