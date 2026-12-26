// apps/mobile/src/components/admin/sections/staffBot/InviteToAppCard.tsx
// "Invite to the app": the active server's invite link, to share (for example in
// Telegram) or show as a QR code. The link opens the Firstline app connected to
// this server, or firstline.care's download page without the app
// (docs/features/app-invite-links-plan.md). Mirrors the web card; works without the bot.
import React, { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import QRCode from 'react-native-qrcode-svg';
import { Smartphone } from 'lucide-react-native';
import { appInviteLink, appInviteMessage } from '@firstline/shared/org';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { useOrgProfile } from '../../../../hooks/useOrgProfile';
import { getActiveBaseUrl } from '../../../../config';
import { Button } from '../../../ui';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import { SYSTEM_MONO_FAMILY } from '../../../../theme/typography';

export function InviteToAppCard() {
  const colors = useThemeColors();
  const { displayName } = useOrgProfile();
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const server = getActiveBaseUrl();
  const link = appInviteLink(server);
  const message = appInviteMessage(displayName, server);

  const share = () => {
    Share.share({ message }).catch(() => {});
  };
  const copy = () => {
    Clipboard.setString(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <View style={styles.titleRow}>
        <Smartphone size={16} color={colors.text} />
        <Text style={[styles.title, { color: colors.text }]}>Invite to the app</Text>
      </View>
      <Text style={[styles.help, { color: colors.textSecondary }]}>
        Send this link to someone, for example in Telegram, or let them scan the code. It opens the
        Firstline app connected to {displayName}. Without the app, it shows how to get it.
      </Text>
      <Text
        selectable
        style={[styles.link, { color: colors.text, backgroundColor: colors.background }]}
      >
        {link}
      </Text>
      <View style={styles.buttons}>
        <Button size="sm" onPress={share}>
          Share
        </Button>
        <Button size="sm" variant="outline" onPress={copy}>
          {copied ? 'Copied' : 'Copy link'}
        </Button>
        <Button size="sm" variant="outline" onPress={() => setShowQr(v => !v)}>
          {showQr ? 'Hide QR code' : 'Show QR code'}
        </Button>
      </View>
      {showQr && (
        <View style={styles.qr} accessibilityLabel="QR code that opens the Firstline app connected to this server">
          <QRCode value={link} size={200} backgroundColor="#fff" color="#000" quietZone={8} />
        </View>
      )}
      <Text style={[styles.small, { color: colors.textSecondary }]}>
        The link only carries this server's address. It doesn't sign anyone in.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { fontSize: typography.fontSize.base, fontWeight: typography.fontWeight.semibold },
  help: { fontSize: typography.fontSize.sm },
  link: {
    fontFamily: SYSTEM_MONO_FAMILY,
    fontSize: typography.fontSize.xs,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  qr: { alignSelf: 'center', padding: spacing.sm, backgroundColor: '#fff', borderRadius: borderRadius.md },
  small: { fontSize: typography.fontSize.xs },
});
