// apps/mobile/src/components/admin/sections/staffBot/StaffBotAdminView.tsx
// Admin: the staff Telegram bot. Status, settings, who can be reached, and a
// delivery log. Mirrors the web section; the bot token is set on the server
// only and shows here as a hint.
import React from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { AlertTriangle, CheckCircle2, Square, SquareCheck, XCircle } from 'lucide-react-native';
import {
  renderStaffBotNotice,
  type StaffBotDetailLevel,
  type StaffBotMode,
  type StaffBotQuietHoursBehavior,
} from '@firstline/shared/staff-bot';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { useOrgProfile } from '../../../../hooks/useOrgProfile';
import { InviteToAppCard } from './InviteToAppCard';
import { useStaffBotAdminViewModel } from '../../../../viewModels/admin/useStaffBotAdminViewModel';
import { Button } from '../../../ui/Button';
import { ToggleSwitch } from '../../../ui/ToggleSwitch';
import { ErrorState, LoadingState } from '../../shared';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import {
  DETAIL_EXAMPLE,
  LEVEL_TEXT,
  LOG_FILTERS,
  MODE_TEXT,
  QUIET_TEXT,
  SIGN_IN_APPROVAL_TEXT,
  coverageSentence,
  deliveryDetail,
  deliveryKindLabel,
  formatWhen,
  staffBotOrgName,
  statsSentence,
  telegramStatusLabel,
} from '../../../../utils/staffBotAdmin';
import { accountTypeWord } from '@firstline/shared/patient';

/** A row of choices; the selected one is filled. */
function Choices<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.choices}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <TouchableOpacity
            key={o.value || 'all'}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled }}
            style={[
              styles.choice,
              {
                borderColor: on ? colors.primary : colors.border,
                backgroundColor: on ? colors.primary : colors.surface,
              },
            ]}
          >
            <Text style={{ color: on ? colors.textInverse : colors.text, fontSize: typography.fontSize.sm }}>
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const colors = useThemeColors();
  return (
    <View style={[styles.section, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {children}
    </View>
  );
}

function SwitchRow({
  label,
  help,
  value,
  disabled,
  onChange,
}: {
  label: string;
  help: string;
  value: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  const colors = useThemeColors();
  // The whole row is one switch, for touch and for VoiceOver.
  return (
    <Pressable
      style={styles.switchRow}
      onPress={() => !disabled && onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={help}
      accessibilityState={{ checked: value, disabled: !!disabled }}
    >
      <View style={styles.flex}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.help, { color: colors.textSecondary }]}>{help}</Text>
      </View>
      <View pointerEvents="none">
        <ToggleSwitch value={value} onValueChange={onChange} disabled={disabled} />
      </View>
    </Pressable>
  );
}

export function StaffBotAdminView() {
  const colors = useThemeColors();
  const vm = useStaffBotAdminViewModel();
  const o = vm.overview;
  // The bot's messages use the name from Organization Profile, as on the web.
  const { profile } = useOrgProfile();
  if (vm.isLoading) return <LoadingState message="Loading…" />;
  if (!o) {
    return <ErrorState message={vm.loadError ?? "Couldn't load."} onRetry={vm.refresh} />;
  }

  const { settings: s, bot, stats, coverage } = o;
  const people = coverage.people;
  const allSelected = people.length > 0 && people.every(p => vm.selected.has(p.userId));
  const muted = { color: colors.textSecondary };
  const text = { color: colors.text };

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={vm.isRefreshing} onRefresh={vm.refresh} />}
    >
      <Text style={[styles.help, muted]}>
        A Telegram bot that sends staff their notices when the app is closed. It works without
        Apple push, so it suits servers that don't have it. Each person connects their own Telegram
        from their profile.
      </Text>

      {vm.notice && (
        <TouchableOpacity
          onPress={vm.clearNotice}
          style={[styles.notice, { borderColor: colors.border }]}
          accessibilityHint="Dismiss"
        >
          <Text style={text}>{vm.notice}</Text>
        </TouchableOpacity>
      )}

      <InviteToAppCard />

      <Section title="Status">
        {!bot.configured ? (
          <View style={styles.gap}>
            <Text style={text}>No bot is set up on this server yet. To add one:</Text>
            <Text style={text}>
              1. In Telegram, message @BotFather, send /newbot and follow the steps.
            </Text>
            <Text style={text}>
              2. Put the token it gives you in the telegram-bots container's environment as
              STAFF_BOT_TOKEN. Use a different bot from the patient bot.
            </Text>
            <Text style={text}>
              3. Restart the telegram-bots container. This page updates within a minute.
            </Text>
          </View>
        ) : (
          <View style={styles.gap}>
            <StatusLine ok>
              Bot @{bot.username}
              {bot.tokenHint ? ` · token ${bot.tokenHint}` : ''}
            </StatusLine>
            <StatusLine ok={bot.online}>
              {bot.online
                ? 'Running'
                : `Not running. Last seen ${formatWhen(bot.heartbeatAt)}. Check the telegram-bots container.`}
            </StatusLine>
            <StatusLine ok={bot.apnsConfigured}>
              {bot.apnsConfigured
                ? 'iPhone push is on (through the push gateway)'
                : "iPhone push is off or can't reach the push gateway"}
            </StatusLine>
            {bot.lastError && (
              <View style={styles.statusLine}>
                <AlertTriangle size={16} color={colors.warning} />
                <Text style={[styles.flex, { color: colors.warning }]}>
                  Last error ({formatWhen(bot.lastErrorAt)}): {bot.lastError}
                </Text>
              </View>
            )}
          </View>
        )}
        <Text style={[styles.help, muted]}>{statsSentence(stats)}</Text>
      </Section>

      <Section title="Settings">
        <SwitchRow
          label="Send notices to Telegram"
          help="When off, nothing goes to Telegram and staff can't connect."
          value={s.enabled}
          disabled={vm.saving || (!bot.configured && !s.enabled)}
          onChange={enabled => vm.save({ enabled })}
        />

        <View style={styles.gap}>
          <Text style={[styles.label, text]}>Who gets what</Text>
          <Choices<StaffBotMode>
            options={(Object.keys(MODE_TEXT) as StaffBotMode[]).map(m => ({
              value: m,
              label: MODE_TEXT[m].label,
            }))}
            value={s.effectiveMode}
            disabled={vm.saving}
            onChange={mode => vm.save({ mode })}
          />
          <Text style={[styles.help, muted]}>{MODE_TEXT[s.effectiveMode].help}</Text>
          {!bot.apnsConfigured && s.effectiveMode !== 'bot_only' && (
            <Text style={[styles.help, { color: colors.warning }]}>
              Apple push isn't set up here, so in practice everyone gets Telegram.
            </Text>
          )}
        </View>

        <View style={styles.gap}>
          <Text style={[styles.label, text]}>How much a notice says</Text>
          <Choices<StaffBotDetailLevel>
            options={(Object.keys(LEVEL_TEXT) as StaffBotDetailLevel[]).map(l => ({
              value: l,
              label: LEVEL_TEXT[l].label,
            }))}
            value={s.detailLevel}
            disabled={vm.saving}
            onChange={detailLevel => vm.save({ detailLevel })}
          />
          <Text style={[styles.help, muted]}>{LEVEL_TEXT[s.detailLevel].help}</Text>
          <Text style={[styles.help, muted]}>
            This is for Telegram only. Phone push about a patient has its own setting in the web
            admin, under Privacy Settings.
          </Text>
          <View style={[styles.example, { backgroundColor: colors.surfaceSecondary }]}>
            <Text style={[styles.help, muted]}>Example:</Text>
            <Text style={text}>
              {renderStaffBotNotice({ ...DETAIL_EXAMPLE, level: s.detailLevel })}
            </Text>
          </View>
        </View>

        <View style={styles.gap}>
          <Text style={[styles.label, text]}>During someone's quiet hours</Text>
          <Choices<StaffBotQuietHoursBehavior>
            options={(Object.keys(QUIET_TEXT) as StaffBotQuietHoursBehavior[]).map(q => ({
              value: q,
              label: QUIET_TEXT[q],
            }))}
            value={s.quietHoursBehavior}
            disabled={vm.saving}
            onChange={quietHoursBehavior => vm.save({ quietHoursBehavior })}
          />
          <Text style={[styles.help, muted]}>Calls ring through quiet hours either way.</Text>
        </View>

        <SwitchRow
          label="Tell people about calls"
          help={
            "Telegram can't ring, but the bot can tell connected staff who is calling (with Apple " +
            "push first, only those the app can't ring). When the call ends the message changes " +
            'to "Missed call" or "Answered call".'
          }
          value={s.callsEnabled}
          disabled={vm.saving}
          onChange={callsEnabled => vm.save({ callsEnabled })}
        />

        <SwitchRow
          label="Remove notices once read"
          help={
            'When someone reads a notice in the app, the bot deletes its Telegram copy, so less ' +
            'stays in Telegram. Telegram only allows this for 48 hours.'
          }
          value={s.deleteOnRead}
          disabled={vm.saving}
          onChange={deleteOnRead => vm.save({ deleteOnRead })}
        />

        <SwitchRow
          label={SIGN_IN_APPROVAL_TEXT.label}
          help={SIGN_IN_APPROVAL_TEXT.help}
          value={s.signInApproval}
          disabled={vm.saving}
          onChange={signInApproval => vm.save({ signInApproval })}
        />

        <View style={styles.gapSmall}>
          <Text style={[styles.label, text]}>Organization name</Text>
          <Text style={[styles.help, muted]}>
            The bot uses{' '}
            <Text style={[styles.label, text]}>
              {staffBotOrgName(profile?.name, s.orgDisplayName)}
            </Text>{' '}
            in its messages. Change it in Organization Profile.
          </Text>
        </View>
      </Section>

      <Section title="Who can be reached">
        <Text style={text}>{coverageSentence(coverage)}</Text>
        <View style={styles.choices}>
          <Button
            size="sm"
            variant="outline"
            disabled={vm.selected.size === 0 || vm.acting}
            onPress={() => vm.act('remind')}
          >
            Remind to connect
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={vm.selected.size === 0 || vm.acting || !s.enabled}
            onPress={() => vm.act('test')}
          >
            Send test
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={vm.selected.size === 0 || vm.acting}
            onPress={() =>
              Alert.alert('Disconnect', `Disconnect Telegram for ${vm.selected.size} selected?`, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Disconnect', style: 'destructive', onPress: () => vm.act('disconnect') },
              ])
            }
          >
            Disconnect
          </Button>
        </View>
        <TouchableOpacity
          style={styles.selectRow}
          onPress={() =>
            vm.setSelected(allSelected ? new Set() : new Set(people.map(p => p.userId)))
          }
          accessibilityRole="checkbox"
          accessibilityState={{ checked: allSelected }}
        >
          {allSelected ? (
            <SquareCheck size={18} color={colors.primary} />
          ) : (
            <Square size={18} color={colors.textSecondary} />
          )}
          <Text style={muted}>
            {vm.selected.size > 0 ? `${vm.selected.size} selected` : 'Select everyone'}
          </Text>
        </TouchableOpacity>
        {people.map(p => {
          const on = vm.selected.has(p.userId);
          return (
            <TouchableOpacity
              key={p.userId}
              onPress={() => vm.toggle(p.userId)}
              style={[styles.person, { borderColor: colors.border }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
            >
              {on ? (
                <SquareCheck size={18} color={colors.primary} />
              ) : (
                <Square size={18} color={colors.textSecondary} />
              )}
              <View style={styles.flex}>
                <Text style={text}>{p.name || p.email}</Text>
                <Text style={[styles.help, muted]}>
                  {accountTypeWord(p.accountType)} · Apple push {p.hasPush ? 'yes' : '—'} ·{' '}
                  {telegramStatusLabel(p.telegram)}
                  {p.telegram?.username ? ` (@${p.telegram.username})` : ''}
                </Text>
                {p.telegram?.lastDeliveryAt && (
                  <Text style={[styles.help, muted]}>
                    Last notice {formatWhen(p.telegram.lastDeliveryAt)}
                  </Text>
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </Section>

      <Section title="Delivery log">
        <Choices<string> options={LOG_FILTERS} value={vm.logStatus} onChange={vm.setLogStatus} />
        <Text style={[styles.help, muted]}>The last 30 days. Message text isn't kept.</Text>
        {vm.log.length === 0 ? (
          <Text style={muted}>Nothing yet.</Text>
        ) : (
          vm.log.map(d => (
            <View key={d.id} style={[styles.logRow, { borderColor: colors.border }]}>
              <Text style={text}>
                {d.name} · {deliveryKindLabel(d.kind)}
              </Text>
              <Text style={[styles.help, muted]}>
                {formatWhen(d.createdAt)} ·{' '}
                <Text
                  style={{
                    color:
                      d.status === 'sent'
                        ? colors.success
                        : d.status === 'failed'
                          ? colors.error
                          : d.status === 'dropped'
                            ? colors.warning
                            : colors.textSecondary,
                  }}
                >
                  {d.status}
                </Text>
                {deliveryDetail(d) ? ` · ${deliveryDetail(d)}` : ''}
              </Text>
            </View>
          ))
        )}
      </Section>
    </ScrollView>
  );
}

function StatusLine({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const colors = useThemeColors();
  return (
    <View style={styles.statusLine}>
      {ok ? (
        <CheckCircle2 size={16} color={colors.success} />
      ) : (
        <XCircle size={16} color={colors.textSecondary} />
      )}
      <Text style={[styles.flex, { color: colors.text }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.md, gap: spacing.md },
  section: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  sectionTitle: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  gap: { gap: spacing.sm },
  gapSmall: { gap: spacing.xs },
  flex: { flex: 1 },
  label: { fontWeight: typography.fontWeight.medium },
  help: { fontSize: typography.fontSize.sm },
  notice: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.sm },
  statusLine: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  example: { borderRadius: borderRadius.md, padding: spacing.sm, gap: 2 },
  selectRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  person: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  logRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, gap: 2 },
});
