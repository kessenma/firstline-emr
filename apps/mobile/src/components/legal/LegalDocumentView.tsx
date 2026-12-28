// apps/mobile/src/components/legal/LegalDocumentView.tsx
//
// Renders a LegalDocument (title, last updated, intro, collapsible sections) on the
// dark sheet used by the terms drawer and the agreement prompt.
// Web twin: apps/web/components/legal/LegalDocumentView.tsx.

import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import type { LegalDocument, ContentBlock } from '@firstline/shared/legal-content';
import { signInGround as ground } from '../../theme/signInGround';
import { typeStyles, fontForWeight } from '../../theme/typography';

const Section: React.FC<{ title: string; children: React.ReactNode; initiallyOpen?: boolean }> = ({
  title,
  children,
  initiallyOpen = false,
}) => {
  const [expanded, setExpanded] = useState(initiallyOpen);

  return (
    <View style={styles.section}>
      <TouchableOpacity
        style={styles.sectionHeader}
        onPress={() => setExpanded(!expanded)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
      >
        <Text style={styles.sectionTitle}>{title}</Text>
        {expanded ? (
          <ChevronUp size={18} color="rgba(255,255,255,0.6)" />
        ) : (
          <ChevronDown size={18} color="rgba(255,255,255,0.6)" />
        )}
      </TouchableOpacity>
      {expanded && <View style={styles.sectionContent}>{children}</View>}
    </View>
  );
};

function renderContentBlock(block: ContentBlock, index: number) {
  switch (block.type) {
    case 'paragraph':
      return (
        <Text key={index} style={styles.bodyText}>
          {block.text}
        </Text>
      );
    case 'list':
      return (
        <View key={index}>
          {block.items.map((item, i) => (
            <Text key={i} style={styles.bodyText}>
              {'\u2022'} {item}
            </Text>
          ))}
        </View>
      );
    case 'labeledList':
      return (
        <View key={index}>
          {block.items.map((item, i) => (
            <Text key={i} style={styles.bodyText}>
              {'\u2022'} <Text style={styles.boldText}>{item.bold}</Text> {item.text}
            </Text>
          ))}
        </View>
      );
    default:
      return null;
  }
}

interface LegalDocumentViewProps {
  document: LegalDocument;
  /** Open every section (the agreement prompt shows the full text). */
  expanded?: boolean;
}

export const LegalDocumentView: React.FC<LegalDocumentViewProps> = ({ document, expanded }) => (
  <>
    <Text style={styles.documentTitle}>{document.title}</Text>
    {!!document.lastUpdated && (
      <Text style={styles.lastUpdated}>Last updated: {document.lastUpdated}</Text>
    )}

    {!!document.intro && <Text style={styles.bodyText}>{document.intro}</Text>}

    {document.sections.map((section, sectionIndex) => (
      <Section key={sectionIndex} title={section.title} initiallyOpen={expanded}>
        {section.content.map((block, blockIndex) => renderContentBlock(block, blockIndex))}
      </Section>
    ))}
  </>
);

const styles = StyleSheet.create({
  documentTitle: {
    ...typeStyles.sectionTitle,
    color: ground.accent,
    marginTop: 20,
    marginBottom: 4,
  },
  lastUpdated: {
    ...typeStyles.caption,
    color: 'rgba(255,255,255,0.4)',
    fontStyle: 'italic',
    marginBottom: 12,
  },
  bodyText: {
    ...typeStyles.reading,
    color: 'rgba(255,255,255,0.75)',
    marginBottom: 8,
  },
  boldText: {
    ...fontForWeight('sans', 700),
  },
  section: {
    marginBottom: 4,
    borderRadius: 10,
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    ...typeStyles.cardTitle,
    color: 'rgba(255,255,255,0.85)',
    flex: 1,
  },
  sectionContent: {
    paddingHorizontal: 4,
    paddingBottom: 8,
  },
});

export default LegalDocumentView;
