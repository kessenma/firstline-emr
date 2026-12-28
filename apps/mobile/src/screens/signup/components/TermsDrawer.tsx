// apps/mobile/src/screens/signup/components/TermsDrawer.tsx
//
// Staff terms of service and privacy policy, as published on the server the app
// points at; the text bundled with the app when the server can't be reached or is
// older. Signup passes the documents it loaded so the version ids it sends are the
// ones shown here; the login screen lets the drawer load them itself.

import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Modal,
  SafeAreaView,
  ActivityIndicator,
} from 'react-native';
import { X } from 'lucide-react-native';
import { signInGround as ground } from '../../../theme/signInGround';
import { LegalDocumentView } from '../../../components/legal/LegalDocumentView';
import { useStaffDocuments } from '../../../hooks/useStaffDocuments';
import type { ShownStaffDocument } from '../../../utils/staffAgreements';
import { typeStyles } from '../../../theme/typography';

interface TermsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  /** Documents already loaded by the caller (signup). Loaded here when omitted. */
  documents?: ShownStaffDocument[] | null;
}

export const TermsDrawer: React.FC<TermsDrawerProps> = ({ isOpen, onClose, documents }) => {
  const own = useStaffDocuments(isOpen && documents === undefined);
  const docs = documents === undefined ? own : documents;
  const contactEmail = docs?.map((d) => d.content.contactEmail).find((e) => !!e);

  return (
    <Modal visible={isOpen} animationType="slide" transparent onRequestClose={onClose}>
      <SafeAreaView style={styles.overlay}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Terms & Privacy</Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <X size={22} color="rgba(255,255,255,0.7)" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
            {docs === null ? (
              <ActivityIndicator style={styles.loading} color="rgba(255,255,255,0.7)" />
            ) : (
              docs.map((doc, i) => (
                <React.Fragment key={doc.kind}>
                  {i > 0 && <View style={styles.divider} />}
                  <LegalDocumentView document={doc.content} />
                </React.Fragment>
              ))
            )}

            {!!contactEmail && (
              <Text style={styles.contactText}>Questions? Contact {contactEmail}</Text>
            )}

            <View style={styles.bottomSpace} />
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: ground.sheet,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  headerTitle: {
    ...typeStyles.sectionTitle,
    color: ground.text,
  },
  scroll: {
    paddingHorizontal: 20,
  },
  loading: {
    marginTop: 40,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginVertical: 20,
  },
  contactText: {
    ...typeStyles.body,
    color: ground.accent,
    textAlign: 'center',
    marginTop: 16,
  },
  bottomSpace: {
    height: 40,
  },
});
