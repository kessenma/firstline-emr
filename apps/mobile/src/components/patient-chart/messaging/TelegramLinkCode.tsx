// apps/mobile/src/components/patient-chart/messaging/TelegramLinkCode.tsx
// Component for generating and displaying a Telegram link code
// Supports QR codes, multi-language instructions, and language override

import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { Link2, Copy, Check, RefreshCw, Globe, ChevronDown } from 'lucide-react-native';
import { copySensitive } from '../../../services/sensitiveClipboard';
import QRCode from 'react-native-qrcode-svg';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, typography } from '../../../utils/theme';
import { getApiUrl } from '../../../config';
import { getStoredToken } from '../../../utils/storage';
import { useSyncConnection } from '../../../hooks/powersync';
import {
  Languages,
  LanguagesList,
  isRtlLanguage,
  normalizeLanguage,
} from '../../../data/languages';
import { errorForLog } from '../../../utils/logSafe';
import { fontForWeight } from '../../../theme/typography';
import { useChartScrollHandlers } from '../chart-header/chartScroll';
import { t } from '@firstline/shared/i18n';

// Localized patient-facing instructions (same as web linkCodeMessages.ts)
const patientInstructions: Record<Languages, (code: string, botUsername: string) => string> = {
  [Languages.ENGLISH]: (code, bot) =>
    `To connect your Telegram to your medical record:\n1. Open Telegram\n2. Search for @${bot}\n3. Send this code: ${code}`,
  [Languages.ARABIC]: (code, bot) =>
    `لربط حساب تيليجرام بسجلك الطبي:\n1. افتح تيليجرام\n2. ابحث عن @${bot}\n3. أرسل هذا الرمز: ${code}`,
  [Languages.FARSI]: (code, bot) =>
    `برای اتصال تلگرام به پرونده پزشکی:\n1. تلگرام را باز کنید\n2. @${bot} را جستجو کنید\n3. این کد را ارسال کنید: ${code}`,
  [Languages.PASHTO]: (code, bot) =>
    `د خپل تلیګرام د طبي ریکارډ سره وصلولو لپاره:\n1. تلیګرام خلاص کړئ\n2. @${bot} وپلټئ\n3. دا کوډ واستوئ: ${code}`,
  [Languages.TURKISH]: (code, bot) =>
    `Telegram'ınızı tıbbi kaydınıza bağlamak için:\n1. Telegram'ı açın\n2. @${bot} arayın\n3. Bu kodu gönderin: ${code}`,
  [Languages.URDU]: (code, bot) =>
    `اپنے ٹیلیگرام کو طبی ریکارڈ سے جوڑنے کے لیے:\n1. ٹیلیگرام کھولیں\n2. @${bot} تلاش کریں\n3. یہ کوڈ بھیجیں: ${code}`,
  [Languages.SPANISH]: (code, bot) =>
    `Para conectar tu Telegram a tu registro médico:\n1. Abre Telegram\n2. Busca @${bot}\n3. Envía este código: ${code}`,
  [Languages.FRENCH]: (code, bot) =>
    `Pour connecter votre Telegram à votre dossier médical :\n1. Ouvrez Telegram\n2. Recherchez @${bot}\n3. Envoyez ce code : ${code}`,
  [Languages.GERMAN]: (code, bot) =>
    `So verbinden Sie Ihr Telegram mit Ihrer Patientenakte:\n1. Öffnen Sie Telegram\n2. Suchen Sie nach @${bot}\n3. Senden Sie diesen Code: ${code}`,
};

// Native language labels for the selector
const nativeLabels: Record<Languages, string> = {
  [Languages.ENGLISH]: 'English',
  [Languages.ARABIC]: 'العربية',
  [Languages.FARSI]: 'فارسی',
  [Languages.PASHTO]: 'پښتو',
  [Languages.TURKISH]: 'Türkçe',
  [Languages.URDU]: 'اردو',
  [Languages.SPANISH]: 'Español',
  [Languages.FRENCH]: 'Français',
  [Languages.GERMAN]: 'Deutsch',
};


// Only the server makes link codes: the code a patient sends must be one the server knows.
// Without a connection the screen makes no code and says so.
export const NEEDS_CONNECTION_MESSAGE = 'Making a link code needs a connection to the server.';

// Bot username — the live production bot (@firstline_care_bot).
// Mobile has no env layer for this, so it is pinned here; keep it in sync with
// NEXT_PUBLIC_TELEGRAM_BOT_NAME on the web app.
const BOT_USERNAME = 'firstline_care_bot';

interface TelegramLinkCodeProps {
  patientId: string;
  patientName: string;
  patientLanguage?: string | null;
}

export const TelegramLinkCode: React.FC<TelegramLinkCodeProps> = ({
  patientId,
  patientName,
  patientLanguage,
}) => {
  const colors = useThemeColors();
  const chartScroll = useChartScrollHandlers();
  const [code, setCode] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<Languages>(
    normalizeLanguage(patientLanguage),
  );
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);

  const { isConnected } = useSyncConnection();

  // Back online: the button is offered again, so the "needs a connection" sentence goes.
  useEffect(() => {
    if (isConnected) setError(current => (current === NEEDS_CONNECTION_MESSAGE ? null : current));
  }, [isConnected]);

  const isRtl = isRtlLanguage(selectedLanguage);

  const generateCode = useCallback(async () => {
    setIsGenerating(true);
    setError(null);

    try {
      if (!isConnected) {
        setError(NEEDS_CONNECTION_MESSAGE);
        return;
      }
      const token = await getStoredToken();
      if (!token) {
        setError('Not authenticated');
        return;
      }

      let response: Response;
      try {
        response = await fetch(
          getApiUrl(`/patient/${patientId}/generate-telegram-link-code`),
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ language: selectedLanguage }),
          },
        );
      } catch (networkError) {
        // The request never reached the server.
        console.warn('[TelegramLinkCode] No connection:', errorForLog(networkError));
        setError(NEEDS_CONNECTION_MESSAGE);
        return;
      }

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(data.error || 'Failed to generate code');
        return;
      }

      const data = await response.json();
      setCode(data.code);
      setExpiresAt(data.expiresAt);
    } catch (err: any) {
      console.error('[TelegramLinkCode] Error:', errorForLog(err));
      setError(err.message || 'Failed to generate code');
    } finally {
      setIsGenerating(false);
    }
  }, [patientId, isConnected, selectedLanguage]);

  const copyCode = useCallback(() => {
    if (!code) return;
    copySensitive(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [code]);

  const copyInstructions = useCallback(() => {
    if (!code) return;
    const instructions = patientInstructions[selectedLanguage](code, BOT_USERNAME);
    copySensitive(instructions);
    Alert.alert('Copied', 'Patient instructions copied to clipboard');
  }, [code, selectedLanguage]);

  const formatExpiry = (iso: string) => {
    const date = new Date(iso);
    const days = Math.ceil((date.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (days <= 0) return 'Expired';
    if (days === 1) return 'Expires tomorrow';
    return `Expires in ${days} days`;
  };

  const deepLink = code ? `https://t.me/${BOT_USERNAME}?start=${code}` : '';

  return (
    <ScrollView
      {...chartScroll}
      contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
    >
      <Link2 size={40} color={colors.textSecondary} />

      <Text style={[styles.title, { color: colors.text }]}>
        Connect to Telegram
      </Text>

      <Text style={[styles.description, { color: colors.textSecondary }]}>
        Generate a code for {patientName} to send to the Telegram bot.
      </Text>

      {!code ? (
        <>
          <TouchableOpacity
            style={[
              styles.generateButton,
              { backgroundColor: colors.primary },
              !isConnected && styles.generateButtonDisabled,
            ]}
            onPress={generateCode}
            disabled={isGenerating || !isConnected}
            accessibilityState={{ disabled: isGenerating || !isConnected }}
          >
            {isGenerating ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <Link2 size={18} color="#fff" />
                <Text style={styles.generateButtonText}>Generate Link Code</Text>
              </>
            )}
          </TouchableOpacity>

          {!isConnected && !error && (
            <Text style={[styles.offlineHint, { color: (colors as any).warning || colors.textSecondary }]}>
              {NEEDS_CONNECTION_MESSAGE}
            </Text>
          )}
        </>
      ) : (
        <View style={styles.codeSection}>
          {/* Code display */}
          <View style={[styles.codeBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.codeText, { color: colors.text }]}>
              {code}
            </Text>
          </View>

          {/* Copy button */}
          <TouchableOpacity
            style={[styles.copyButton, { backgroundColor: copied ? colors.success || '#22c55e' : colors.primary }]}
            onPress={copyCode}
          >
            {copied ? (
              <>
                <Check size={16} color="#fff" />
                <Text style={styles.copyButtonText}>Copied!</Text>
              </>
            ) : (
              <>
                <Copy size={16} color="#fff" />
                <Text style={styles.copyButtonText}>Copy Code</Text>
              </>
            )}
          </TouchableOpacity>

          {/* Expiry info */}
          {expiresAt && (
            <Text style={[styles.expiryText, { color: colors.textSecondary }]}>
              {formatExpiry(expiresAt)}
            </Text>
          )}

          {/* QR Code */}
          <View style={[styles.qrContainer, { backgroundColor: '#fff', borderColor: colors.border }]}>
            <Text style={[styles.qrLabel, { color: colors.textSecondary }]}>
              Or scan to open in Telegram:
            </Text>
            <QRCode
              value={deepLink}
              size={180}
              backgroundColor="#fff"
              color="#000"
            />
          </View>

          {/* Language override */}
          <View style={styles.languageSection}>
            <TouchableOpacity
              style={[styles.languageSelector, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => setShowLanguagePicker(!showLanguagePicker)}
            >
              <Globe size={16} color={colors.textSecondary} />
              <Text style={[styles.languageSelectorText, { color: colors.text }]}>
                {t('Patient instructions: {language}', { language: nativeLabels[selectedLanguage] })}
              </Text>
              <ChevronDown size={16} color={colors.textSecondary} />
            </TouchableOpacity>

            {showLanguagePicker && (
              <View style={[styles.languageList, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                {LanguagesList.map((lang: string) => (
                  <TouchableOpacity
                    key={lang}
                    style={[
                      styles.languageOption,
                      selectedLanguage === lang && { backgroundColor: colors.primary + '20' },
                    ]}
                    onPress={() => {
                      setSelectedLanguage(lang as Languages);
                      setShowLanguagePicker(false);
                    }}
                  >
                    <Text style={[
                      styles.languageOptionText,
                      { color: selectedLanguage === lang ? colors.primary : colors.text },
                    ]}>
                      {nativeLabels[lang as Languages]} ({lang})
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

          {/* Patient instructions in selected language */}
          <View style={[styles.instructionBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.instructionHeader}>
              <Text style={[styles.instructionTitle, { color: colors.text }]}>
                {t('Patient Instructions ({language})', { language: nativeLabels[selectedLanguage] })}
              </Text>
              <TouchableOpacity onPress={copyInstructions}>
                <Copy size={14} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text
              style={[
                styles.instructionText,
                { color: colors.textSecondary },
                isRtl && { textAlign: 'right', writingDirection: 'rtl' },
              ]}
            >
              {patientInstructions[selectedLanguage](code, BOT_USERNAME)}
            </Text>
          </View>

          {/* Regenerate */}
          <TouchableOpacity
            style={styles.regenerateButton}
            onPress={() => {
              setCode(null);
              setExpiresAt(null);
            }}
          >
            <RefreshCw size={14} color={colors.textSecondary} />
            <Text style={[styles.regenerateText, { color: colors.textSecondary }]}>
              Generate new code
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {error && (
        <Text style={[styles.errorText, { color: colors.error || '#ef4444' }]}>
          {error}
        </Text>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  title: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
    marginTop: spacing.md,
    textAlign: 'center',
  },
  description: {
    fontSize: typography.fontSize.base,
    marginTop: spacing.sm,
    textAlign: 'center',
    lineHeight: typography.fontSize.base * 1.5,
    marginBottom: spacing.lg,
  },
  generateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: 12,
  },
  generateButtonDisabled: {
    opacity: 0.5,
  },
  generateButtonText: {
    color: '#fff',
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  offlineHint: {
    fontSize: typography.fontSize.sm,
    marginTop: spacing.md,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  codeSection: {
    alignItems: 'center',
    width: '100%',
  },
  codeBox: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    borderRadius: 16,
    borderWidth: 2,
    marginBottom: spacing.md,
  },
  codeText: {
    fontSize: 36,
    letterSpacing: 8,
    ...fontForWeight('mono', 700),
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 8,
    marginBottom: spacing.sm,
  },
  copyButtonText: {
    color: '#fff',
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
  },
  expiryText: {
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.md,
  },
  qrContainer: {
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  qrLabel: {
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.sm,
  },
  languageSection: {
    width: '100%',
    marginBottom: spacing.md,
  },
  languageSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: 8,
    borderWidth: 1,
  },
  languageSelectorText: {
    flex: 1,
    fontSize: typography.fontSize.sm,
  },
  languageList: {
    marginTop: spacing.xs,
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  languageOption: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  languageOptionText: {
    fontSize: typography.fontSize.sm,
  },
  instructionBox: {
    width: '100%',
    padding: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  instructionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  instructionTitle: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },
  instructionText: {
    fontSize: typography.fontSize.sm,
    lineHeight: typography.fontSize.sm * 1.6,
  },
  regenerateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  regenerateText: {
    fontSize: typography.fontSize.sm,
  },
  errorText: {
    fontSize: typography.fontSize.sm,
    marginTop: spacing.md,
    textAlign: 'center',
  },
});

export default TelegramLinkCode;
