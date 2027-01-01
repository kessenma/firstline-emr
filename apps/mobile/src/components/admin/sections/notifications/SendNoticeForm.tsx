// apps/mobile/src/components/admin/sections/notifications/SendNoticeForm.tsx
//
// Admin › Notifications › Send: the web's whole send form on a phone (docs/features/admin-parity
// M2): message, type, who gets it, a description with list buttons, an action address, links
// and pictures. Pictures come from the photo picker the app already has
// (react-native-image-picker), one per pick, and go to the same upload route as the web's; the
// picker's copy is deleted once uploaded (services/pickedFiles).

import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import {
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  Link as LinkIcon,
  List,
  ListOrdered,
  Plus,
  Send,
  X,
} from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { thrownText } from '../../../../utils/apiFailure';
import { discardPickedFile } from '../../../../services/pickedFiles';
import { fileSizeText, insertListPrefix } from '../../../../utils/admin/notificationsAdmin';
import { spacing } from '../../../../utils/theme';
import type { useNotificationsViewModel } from '../../../../viewModels/admin/useNotificationsViewModel';
import { ConfirmDialog } from '../../shared';
import { Button } from '../../../ui/Button';
import { ChoiceRow, PartCard, partStyles } from './NotificationParts';
import { errorBoxColors } from '../../../../utils/statusBox';

type NoticeVm = ReturnType<typeof useNotificationsViewModel>;

const TYPES = [
  { value: 'announcement' as const, label: 'Announcement' },
  { value: 'alert' as const, label: 'Alert' },
  { value: 'reminder' as const, label: 'Reminder' },
];

function recipientsText(doctors: boolean, triage: boolean): string {
  const out: string[] = [];
  if (doctors) out.push('clinicians');
  if (triage) out.push('triage specialists');
  return out.join(' and ') || 'nobody';
}

function Check({ checked, label, onPress }: { checked: boolean; label: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      style={styles.check}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
    >
      <View
        style={[
          styles.checkBox,
          { backgroundColor: checked ? colors.primary : 'transparent', borderColor: checked ? colors.primary : colors.borderStrong ?? colors.border },
        ]}
      >
        {checked ? <CheckCircle2 size={16} color={colors.textInverse} /> : null}
      </View>
      <Text style={[partStyles.body, { color: colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function SendNoticeForm({ vm }: { vm: NoticeVm }) {
  const colors = useThemeColors();
  const [confirming, setConfirming] = useState(false);
  const [selection, setSelection] = useState({ start: 0, end: 0 });

  const inputStyle = [
    partStyles.input,
    { backgroundColor: colors.background, color: colors.text, borderColor: colors.border },
  ];

  const addListPrefix = (prefix: '- ' | '1. ') => {
    const next = insertListPrefix(vm.description, selection, prefix);
    vm.setDescription(next.value);
    setSelection({ start: next.cursor, end: next.cursor });
  };

  const pickImage = async () => {
    const result = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1 });
    const asset = result.assets?.[0];
    if (result.didCancel || !asset?.uri) return;
    await vm.uploadImage({
      uri: asset.uri,
      name: asset.fileName || `notice-${Date.now()}.jpg`,
      type: asset.type || 'image/jpeg',
      size: asset.fileSize,
    });
    // The picker's copy is no longer needed once the server has it, or refused it.
    await discardPickedFile(asset.uri);
  };

  const send = async () => {
    setConfirming(false);
    try {
      await vm.sendNotification();
      Alert.alert('Sent', 'The notification was sent.');
    } catch (err) {
      Alert.alert("Couldn't send", thrownText(err, 'Failed to send notification. Please try again.'));
    }
  };

  return (
    <PartCard title="Send a notification" icon={Send}>
      <View>
        <Text style={[partStyles.label, { color: colors.textSecondary }]}>Message (needed)</Text>
        <TextInput
          style={[inputStyle, styles.multiline]}
          value={vm.message}
          onChangeText={vm.setMessage}
          placeholder="Enter notification message..."
          placeholderTextColor={colors.placeholder}
          multiline
          textAlignVertical="top"
          accessibilityLabel="Message"
        />
      </View>

      <ChoiceRow label="Type" choices={TYPES} value={vm.type} onChange={vm.setType} />

      <View>
        <Text style={[partStyles.label, { color: colors.textSecondary }]}>Who gets it (at least one)</Text>
        <Check checked={vm.notifyDoctors} label="Notify Clinicians" onPress={() => vm.setNotifyDoctors(!vm.notifyDoctors)} />
        <Check
          checked={vm.notifyTriage}
          label="Notify Triage Specialists"
          onPress={() => vm.setNotifyTriage(!vm.notifyTriage)}
        />
      </View>

      <View>
        <Text style={[partStyles.label, { color: colors.textSecondary }]}>Description (optional)</Text>
        <View style={[partStyles.row, styles.listButtons]}>
          <Button variant="outline" size="sm" leftIcon={List} onPress={() => addListPrefix('- ')}>
            Bullet list
          </Button>
          <Button variant="outline" size="sm" leftIcon={ListOrdered} onPress={() => addListPrefix('1. ')}>
            Numbered list
          </Button>
        </View>
        <TextInput
          style={[inputStyle, styles.multiline]}
          value={vm.description}
          onChangeText={vm.setDescription}
          selection={selection}
          onSelectionChange={e => setSelection(e.nativeEvent.selection)}
          placeholder="More detail. Lines starting with - or 1. show as lists."
          placeholderTextColor={colors.placeholder}
          multiline
          textAlignVertical="top"
          accessibilityLabel="Description"
        />
      </View>

      <View>
        <Text style={[partStyles.label, { color: colors.textSecondary }]}>Action address (optional)</Text>
        <TextInput
          style={inputStyle}
          value={vm.actionUrl}
          onChangeText={vm.setActionUrl}
          placeholder="/profile, /profile?section=security"
          placeholderTextColor={colors.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          accessibilityLabel="Action address"
        />
        <Text style={[partStyles.small, styles.hint, { color: colors.textSecondary }]}>
          Where the notification opens when tapped, as a path on this server.
        </Text>
      </View>

      <View style={styles.group}>
        <View style={partStyles.row}>
          <Text style={[partStyles.label, styles.grow, { color: colors.textSecondary }]}>Links (optional)</Text>
          <Button variant="outline" size="sm" leftIcon={Plus} onPress={vm.addLink}>
            Add link
          </Button>
        </View>
        {vm.links.map((link, index) => (
          <View key={index} style={[partStyles.item, { borderColor: colors.border }]}>
            <View style={partStyles.row}>
              <LinkIcon size={16} color={colors.textSecondary} />
              <Text style={[partStyles.small, styles.grow, { color: colors.textSecondary }]}>Link {index + 1}</Text>
              <Button
                variant="ghost"
                size="icon-sm"
                icon={X}
                accessibilityLabel={`Remove link ${index + 1}`}
                onPress={() => vm.removeLink(index)}
              />
            </View>
            <TextInput
              style={inputStyle}
              value={link.displayName}
              onChangeText={v => vm.updateLink(index, 'displayName', v)}
              placeholder="Display name"
              placeholderTextColor={colors.placeholder}
              accessibilityLabel={`Link ${index + 1} name`}
            />
            <TextInput
              style={inputStyle}
              value={link.url}
              onChangeText={v => vm.updateLink(index, 'url', v)}
              placeholder="https://..."
              placeholderTextColor={colors.placeholder}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              accessibilityLabel={`Link ${index + 1} address`}
            />
          </View>
        ))}
      </View>

      <View style={styles.group}>
        <View style={partStyles.row}>
          <Text style={[partStyles.label, styles.grow, { color: colors.textSecondary }]}>Pictures (optional)</Text>
          <Button variant="outline" size="sm" leftIcon={ImageIcon} loading={vm.isUploadingImage} onPress={pickImage}>
            {vm.isUploadingImage ? 'Uploading…' : 'Add picture'}
          </Button>
        </View>
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>PNG, JPG or WebP, up to 10 MB each.</Text>
        {vm.images.map((img, index) => (
          <View key={`${img.filePath}-${index}`} style={[partStyles.item, partStyles.row, { borderColor: colors.border }]}>
            <ImageIcon size={18} color={colors.textSecondary} />
            <View style={styles.grow}>
              <Text style={[partStyles.body, { color: colors.text }]} numberOfLines={1}>
                {img.fileName}
              </Text>
              <Text style={[partStyles.small, { color: colors.textSecondary }]}>{fileSizeText(img.fileSize)}</Text>
            </View>
            <Button
              variant="ghost"
              size="icon-sm"
              icon={X}
              accessibilityLabel={`Remove ${img.fileName}`}
              onPress={() => vm.removeImage(index)}
            />
          </View>
        ))}
      </View>

      <Button
        leftIcon={Send}
        onPress={() => setConfirming(true)}
        disabled={!vm.canSend || vm.isSending || vm.isUploadingImage}
        loading={vm.isSending}
      >
        {vm.isSending ? 'Sending…' : 'Send notification'}
      </Button>

      {vm.sendError ? (
        <View
          style={[styles.errorBanner, { backgroundColor: errorBoxColors(colors).background }]}
          accessibilityRole="alert"
        >
          <AlertCircle size={16} color={colors.errorText} />
          <Text style={[partStyles.body, styles.grow, { color: colors.errorText }]}>{vm.sendError.message}</Text>
        </View>
      ) : null}

      <ConfirmDialog
        visible={confirming}
        title="Send notification"
        message={`Send this ${vm.type} to ${recipientsText(vm.notifyDoctors, vm.notifyTriage)}? It goes out as a push notification at once.`}
        confirmLabel="Send"
        cancelLabel="Cancel"
        variant="info"
        onConfirm={send}
        onCancel={() => setConfirming(false)}
        loading={vm.isSending}
      />
    </PartCard>
  );
}

const styles = StyleSheet.create({
  multiline: {
    minHeight: 96,
    paddingTop: spacing.sm,
  },
  check: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
  },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listButtons: {
    flexWrap: 'wrap',
    marginBottom: spacing.sm,
  },
  hint: {
    marginTop: spacing.xs,
  },
  group: {
    gap: spacing.sm,
  },
  grow: {
    flex: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: spacing.md,
    borderRadius: 8,
    gap: spacing.sm,
  },
});
