// apps/mobile/src/components/org/StaffAgreementPrompt.tsx
//
// After an admin publishes staff terms or a privacy policy with "staff must agree
// again", signed-in staff see it once here and agree before going on. The only other
// way out is signing out. Web twin: apps/web/components/org/StaffAgreementPrompt.tsx.
//
// Checked after sign-in and, at most once more per session, when the app comes back to
// the foreground. Fails open: if the server can't be reached, nothing is shown, so an
// offline clinician is never blocked.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type AppStateStatus,
} from 'react-native';
import { LEGAL_DOCUMENT_LABELS } from '@firstline/shared/org';
import { LegalDocumentView } from '../legal/LegalDocumentView';
import {
  fetchPendingAgreements,
  fetchStaffDocument,
  recentlyAgreedVersionIds,
  recordAgreements,
} from '../../services/OrgLegalService';
import {
  buildAgreementBody,
  toAgreementPlatform,
  withoutRecentlyAgreed,
  type PendingAgreement,
  type ShownStaffDocument,
  type StaffDocumentKind,
} from '../../utils/staffAgreements';
import { signInGround as ground } from '../../theme/signInGround';
import { typeStyles } from '../../theme/typography';

interface StaffAgreementPromptProps {
  /** The signed-in user; a new id starts a new session of checks. */
  userId: string | null | undefined;
  onSignOut: () => void;
}

type Shown = { pending: PendingAgreement[]; docs: ShownStaffDocument[] };

export const StaffAgreementPrompt: React.FC<StaffAgreementPromptProps> = ({
  userId,
  onSignOut,
}) => {
  const [shown, setShown] = useState<Shown | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checkedOk = useRef(false);
  const foregroundChecked = useRef(false);
  const checking = useRef(false);

  /** Returns true when the server answered (whatever the answer). */
  const check = useCallback(async (): Promise<boolean> => {
    if (checking.current) return false;
    checking.current = true;
    try {
      const result = await fetchPendingAgreements();
      if (!result.ok) return false;
      const pending = withoutRecentlyAgreed(result.pending, recentlyAgreedVersionIds());
      if (pending.length === 0) {
        setShown(null);
        return true;
      }
      const docs = await Promise.all(pending.map((p) => fetchStaffDocument(p.kind)));
      // Can't show the text: don't ask to agree to it. Try again later.
      if (docs.some((d) => !d)) return false;
      setError(null);
      setShown({ pending, docs: docs as ShownStaffDocument[] });
      return true;
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    checkedOk.current = false;
    foregroundChecked.current = false;
    setShown(null);
    if (!userId) return;

    let cancelled = false;
    check().then((ok) => {
      if (!cancelled && ok) checkedOk.current = true;
    });

    let previous: AppStateStatus = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      const cameForward = next === 'active' && previous !== 'active';
      previous = next;
      if (!cameForward) return;
      if (checkedOk.current) {
        if (foregroundChecked.current) return;
        foregroundChecked.current = true;
      }
      check().then((ok) => {
        if (!cancelled && ok) checkedOk.current = true;
      });
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [userId, check]);

  const agree = useCallback(async () => {
    if (!shown) return;
    setSaving(true);
    setError(null);
    const shownIds: Partial<Record<StaffDocumentKind, string | null>> = {};
    for (const d of shown.docs) shownIds[d.kind] = d.versionId;
    const result = await recordAgreements(
      buildAgreementBody(shown.pending, shownIds, toAgreementPlatform(Platform.OS)),
    );
    setSaving(false);
    if (result === 'failed') {
      setError('Could not save. Check your connection and try again.');
      return;
    }
    // Saved, or the connection dropped: either way, let them work. If it wasn't
    // saved, the next sign-in asks again.
    setShown(null);
  }, [shown]);

  if (!shown) return null;

  const title =
    shown.pending.length === 1
      ? `Updated ${LEGAL_DOCUMENT_LABELS[shown.pending[0].kind].toLowerCase()}`
      : 'Updated terms and privacy policy';

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      // Android back button: the prompt can't be dismissed without agreeing or signing out.
      onRequestClose={() => {}}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.description}>Please read and agree to continue.</Text>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {shown.docs.map((doc, i) => (
            <React.Fragment key={doc.kind}>
              {i > 0 && <View style={styles.divider} />}
              <LegalDocumentView document={doc.content} expanded />
            </React.Fragment>
          ))}
        </ScrollView>

        <View style={styles.footer}>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <TouchableOpacity
            style={[styles.agreeButton, saving && styles.disabled]}
            onPress={agree}
            disabled={saving}
            activeOpacity={0.8}
            accessibilityRole="button"
          >
            {saving ? (
              <ActivityIndicator color={ground.fillForeground} />
            ) : (
              <Text style={styles.agreeText}>I agree</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.signOutButton}
            onPress={onSignOut}
            disabled={saving}
            accessibilityRole="button"
          >
            <Text style={styles.signOutText}>Sign out</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ground.sheet,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  title: {
    ...typeStyles.sectionTitle,
    color: ground.text,
  },
  description: {
    ...typeStyles.body,
    marginTop: 4,
    color: 'rgba(255,255,255,0.7)',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginVertical: 20,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  error: {
    ...typeStyles.body,
    color: ground.errorText,
    marginBottom: 8,
    textAlign: 'center',
  },
  agreeButton: {
    backgroundColor: ground.fill,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  disabled: {
    opacity: 0.6,
  },
  agreeText: {
    ...typeStyles.cardTitle,
    color: ground.fillForeground,
  },
  signOutButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  signOutText: {
    ...typeStyles.body,
    color: 'rgba(255,255,255,0.7)',
  },
});

export default StaffAgreementPrompt;
