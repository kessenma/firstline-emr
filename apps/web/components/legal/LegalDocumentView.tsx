import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { LegalDocument, ContentBlock } from '@firstline/shared/legal-content';
import { T } from '@firstline/shared/i18n/react';

function renderContentBlock(block: ContentBlock, index: number) {
  switch (block.type) {
    case 'paragraph':
      return (
        <p
          key={index}
          className="text-foreground bg-muted p-4 rounded-lg"
        >
          {block.text.split('\n').map((line, i, arr) => (
            <React.Fragment key={i}>
              {line}
              {i < arr.length - 1 && <br />}
            </React.Fragment>
          ))}
        </p>
      );
    case 'list':
      return (
        <ul
          key={index}
          className="list-disc list-inside text-foreground bg-muted p-4 rounded-lg space-y-1"
        >
          {block.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      );
    case 'labeledList':
      return (
        <ul
          key={index}
          className="list-disc list-inside text-foreground bg-muted p-4 rounded-lg space-y-1"
        >
          {block.items.map((item, i) => (
            <li key={i}>
              <strong className="text-primary">{item.bold}</strong> {item.text}
            </li>
          ))}
        </ul>
      );
  }
}

interface LegalDocumentContentProps {
  document: LegalDocument;
  /** "rtl" for Arabic, Farsi, Pashto and Urdu. */
  dir?: 'ltr' | 'rtl';
  lang?: string;
  /** Show the title. Off when the surrounding UI already shows it. */
  showTitle?: boolean;
}

/** The sections of a legal document, without a card or scroll area. */
export const LegalDocumentContent: React.FC<LegalDocumentContentProps> = ({
  document: doc,
  dir,
  lang,
  showTitle = false,
}) => (
  <div className="flex flex-col gap-6" dir={dir} lang={lang}>
    {showTitle && (
      <h2 className="text-2xl font-bold text-primary">{doc.title}</h2>
    )}
    {doc.intro && (
      <p className="text-foreground bg-muted p-4 rounded-lg whitespace-pre-line">{doc.intro}</p>
    )}
    {doc.sections.map((section, sectionIndex) => (
      <section key={sectionIndex} className="flex flex-col gap-2">
        <h3 className="text-xl font-semibold text-primary">{section.title}</h3>
        <div className="flex flex-col gap-2">
          {section.content.map((block, blockIndex) => renderContentBlock(block, blockIndex))}
        </div>
      </section>
    ))}
  </div>
);

interface LegalDocumentViewProps {
  document: LegalDocument;
}

const LegalDocumentView: React.FC<LegalDocumentViewProps> = ({ document: doc }) => {
  return (
    <div className="container mx-auto py-8 px-4">
      <Card className="max-w-3xl mx-auto bg-card">
        <CardHeader>
          <CardTitle className="text-page-title text-center text-foreground pb-2 border-b-2 border-primary">
            {doc.title}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ScrollArea className="h-[70vh] pr-4">
            <div className="space-y-6">
              <p className="text-lg text-muted-foreground text-center italic">
                <T>Last updated: <u>{doc.lastUpdated}</u></T>
              </p>

              <LegalDocumentContent document={doc} />

              {doc.contactEmail && (
                <p className="text-muted-foreground text-center bg-muted mt-8 py-2 rounded-lg">
                  <T>If you have any questions, please contact us at{' '}
                  <a
                    href={`mailto:${doc.contactEmail}`}
                    className="text-primary hover:underline"
                  >
                    {doc.contactEmail}
                  </a>
                  .</T>
                </p>
              )}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
};

export default LegalDocumentView;
