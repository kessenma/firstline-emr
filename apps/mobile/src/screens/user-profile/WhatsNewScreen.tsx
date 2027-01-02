// apps/mobile/src/screens/user-profile/WhatsNewScreen.tsx
// Profile → What's new: the same list as the launch sheet, any time
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W5). Lines that are new since
// the seen set this run started with carry a "New" tag (W11, Q4); they keep it until the app is
// started again, also after the launch sheet showed them.
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { useBottomChromeInset } from '../../hooks/useBottomChrome';
import { WhatsNewList } from '../../components/whats-new/WhatsNewList';
import { getActiveBaseUrl } from '../../config';
import { captureLaunchState } from '../../whatsNew/launchState';
import { readerFor } from '../../whatsNew/rules';
import { usePhoneWhatsNew, webWhatsNewUrl } from '../../whatsNew/usePhoneWhatsNew';
import { spacing } from '../../utils/theme';

export default function WhatsNewScreen() {
  const { user } = useAuth();
  const { view, docsUrl } = usePhoneWhatsNew(readerFor(user));
  const bottom = useBottomChromeInset();
  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + spacing.lg }]} testID="whats-new-screen">
      <WhatsNewList
        view={view}
        tagsAgainst={captureLaunchState().seenAtStart}
        webUrl={webWhatsNewUrl(getActiveBaseUrl())}
        docsUrl={docsUrl}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
  },
});
