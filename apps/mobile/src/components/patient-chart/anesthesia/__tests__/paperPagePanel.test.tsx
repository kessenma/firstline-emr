// The paper pages of a case on the Summary (round 2, D12): PaperPagePanel and its place in
// SummaryView. What these tests hold:
//   - with the anesthesia record off the panel draws nothing and runs no query;
//   - the count line and the other words are the web's;
//   - a page added after the signature says so;
//   - a page taken offline shows as waiting; a refusal is the server's sentence;
//   - the button is not drawn on a demo, nor for an account that may only read;
//   - the phone hands the photo on with its case and decides nothing itself.
// Made-up ids only.
import React from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { PAPER_PAGE_SOURCE, templateByKey } from '@firstline/shared/anesthesia';
import { anesCase, at, event, record } from '@firstline/shared/anesthesia/testing';
import { setActiveI18n, setLanguage } from '@firstline/shared/i18n';
import * as webWords from '../../../../../../web/lib/anesthesia/paperPagesView';
import type { PhoneCase } from '../../../../utils/anesthesia/rows';
import { STACK_FONT_SCALE } from '../../../../utils/textScale';

let mockBetaFeatures: string[] = ['anesthesia_record'];
let mockDemo = false;
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { displayName: 'Clinic', betaFeatures: mockBetaFeatures }, isDemo: mockDemo }),
}));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

// This phone's tables: the case's pages and the patient's queued photos.
let mockPageRows: Record<string, unknown>[] = [];
let mockQueueRows: Record<string, unknown>[] = [];
let mockOnline = true;
const mockService = { query: jest.fn(), execute: jest.fn() };
const mockQuery = jest.fn((sql: string, _params: unknown[], _options?: { enabled?: boolean }) => ({
  data: /FROM patient_media/.test(sql) ? mockPageRows : /FROM offline_queue/.test(sql) ? mockQueueRows : [],
  error: null,
  refetch: jest.fn(async () => {}),
}));
jest.mock('../../../../hooks/powersync', () => ({
  usePowerSync: () => ({ service: mockService, isInitialized: true }),
  usePowerSyncQuery: (sql: string, params: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
  useSyncConnection: () => ({ isConnected: mockOnline }),
}));

// The camera, the file system and the upload: what the panel asks of them is what is tested.
const mockWork = {
  pickPaperPagePhotos: jest.fn(async (_from: string) => [{ uri: 'file:///tmp/page.jpg', fileName: 'page.jpg' }]),
  addPaperPage: jest.fn(async (_input: Record<string, unknown>): Promise<Record<string, unknown>> => ({ kind: 'waiting' })),
  paperPageAddresses: jest.fn(async (page: { url: string }) => ({ uri: `https://files.example.org/${page.url}`, thumb: `https://files.example.org/thumb/${page.url}` })),
  queuedPaperPageUri: jest.fn((page: { id: string }) => `file:///docs/queued-photos/${page.id}.jpg`),
  discardRefusedPaperPages: jest.fn(async () => {}),
  freshPaperPageAddress: jest.fn(async () => null),
};
jest.mock('../../../../services/paperPages', () => mockWork);

// The full-screen viewer as a plain view that says what it was given.
jest.mock('../../../ui/FullScreenMediaViewer', () => {
  const { Text: T, View } = require('react-native');
  return {
    FullScreenMediaViewer: (props: { items: { uri: string; fileName: string }[]; initialIndex: number; renderFooter: (item: unknown, index: number) => React.ReactNode }) => (
      <View testID="paper-viewer">
        <T testID="paper-viewer-item">{`${props.items[props.initialIndex].fileName} ${props.items[props.initialIndex].uri}`}</T>
        <T testID="paper-viewer-count">{String(props.items.length)}</T>
        {props.renderFooter(props.items[props.initialIndex], props.initialIndex)}
      </View>
    ),
  };
});
jest.mock('../../../ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../PrivacyCover', () => ({ PrivacyCover: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});

import { PaperPagePanel } from '../PaperPagePanel';
import { SummaryView } from '../SummaryView';

jest.setTimeout(30_000);

const SIGNED_AT = '2026-12-29 15:00:00.000Z';
const pageRow = (id: string, uploaded_at: string, over: Record<string, unknown> = {}) => ({
  id,
  url: `prod/patient-media/${id}.jpg`,
  content_type: 'image/jpeg',
  source: PAPER_PAGE_SOURCE,
  case_id: 'case-7',
  uploaded_at,
  ...over,
});
const queued = (id: string, error: string | null = null, caseId = 'case-7') => ({
  id,
  data: JSON.stringify({ file: `${id}.jpg`, fileName: 'page.jpg', caseId, source: PAPER_PAGE_SOURCE }),
  error,
  created_at: '2026-12-29T14:00:00.000Z',
});

const panel = (over: Partial<React.ComponentProps<typeof PaperPagePanel>> = {}) => (
  <PaperPagePanel patientId="patient-1" caseId="case-7" signedAt={null} mayAdd {...over} />
);

/** Presses the button, then the choice with this label in the question the phone asks. */
async function addFrom(view: ReturnType<typeof render>, label: string) {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  fireEvent.press(view.getByTestId('anesthesia-paper-add'));
  const [title, , buttons] = alert.mock.calls[alert.mock.calls.length - 1];
  const choice = (buttons ?? []).find((b) => b.text === label);
  if (!choice?.onPress) throw new Error(`no choice "${label}" in "${title}"`);
  await act(async () => {
    choice.onPress!();
  });
  return { title, labels: (buttons ?? []).map((b) => b.text) };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockBetaFeatures = ['anesthesia_record'];
  mockDemo = false;
  mockOnline = true;
  mockPageRows = [];
  mockQueueRows = [];
});

describe('with the anesthesia record off', () => {
  it('draws nothing, runs no query and loads nothing of the camera or the upload', () => {
    mockBetaFeatures = [];
    mockPageRows = [pageRow('a', '2026-12-29 14:05:00.000Z')];
    mockQueueRows = [queued('q1')];
    const view = render(panel());
    expect(view.toJSON()).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
    for (const work of Object.values(mockWork)) expect(work).not.toHaveBeenCalled();
  });

  it('draws and asks once it is on', async () => {
    mockPageRows = [pageRow('a', '2026-12-29 14:05:00.000Z')];
    const view = render(panel());
    expect(view.getByTestId('anesthesia-paper-pages')).toBeTruthy();
    expect(mockQuery.mock.calls.map((c) => [c[0].match(/FROM (\w+)/)![1], c[1], c[2]])).toEqual(
      expect.arrayContaining([
        ['patient_media', ['case-7', PAPER_PAGE_SOURCE], { enabled: true }],
        ['offline_queue', ['upload_patient_photo', 'patient-1'], { enabled: true }],
      ]),
    );
    await waitFor(() => expect(mockWork.paperPageAddresses).toHaveBeenCalled());
  });
});

describe('the words of the panel', () => {
  it('a case without a page says so in the web\'s sentence, under the web\'s title and note', () => {
    const view = render(panel());
    expect(view.getByText(webWords.PAPER_PAGES_TITLE)).toBeTruthy();
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe(webWords.NO_PAPER_PAGE);
    expect(view.getByText(webWords.PAPER_PAGES_NOTE)).toBeTruthy();
    expect(view.queryByTestId('anesthesia-paper-list')).toBeNull();
    expect(view.getByText('Add a photo of the paper record')).toBeTruthy();
  });

  it('says how many pages there are in the web\'s words', async () => {
    mockPageRows = [pageRow('b', '2026-12-29 14:10:00.000Z'), pageRow('a', '2026-12-29 14:05:00.000Z')];
    const view = render(panel());
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe(webWords.paperPagesPrintLine(2));
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe('Paper pages: 2, kept in the chart');
    // Oldest first, each with its name and when it was added.
    expect(view.getByText('Page 1')).toBeTruthy();
    expect(view.getByText('Page 2')).toBeTruthy();
    expect(view.getAllByText(/^Added \d{1,2} Dec 2026 \d{2}:\d{2}$/)).toHaveLength(2);
    await waitFor(() => expect(view.getByLabelText('Open paper page 1 of 2').props.accessibilityState).toEqual({ disabled: false }));
  });

  it('a page added after the signature says so, as the web does; one from before does not', async () => {
    mockPageRows = [pageRow('before', '2026-12-29 14:05:00.000Z'), pageRow('after', '2026-12-29 15:30:00.000Z')];
    const view = render(panel({ signedAt: SIGNED_AT }));
    const lines = view.getAllByText(/^Added /).map((n) => n.props.children as string);
    expect(lines).toEqual(mockPageRows.map((r) => webWords.paperPageLine({ id: '', url: '', uploadedAt: r.uploaded_at as string }, SIGNED_AT)));
    expect(lines[0]).not.toContain('signed');
    expect(lines[1]).toMatch(/, after the record was signed$/);
    // A signed case still offers the button: a page can be added afterwards.
    expect(view.getByTestId('anesthesia-paper-add')).toBeTruthy();
    await waitFor(() => expect(mockWork.paperPageAddresses).toHaveBeenCalled());
  });
});

describe('who is offered the button', () => {
  it('an account that may only read gets the pages and no button', () => {
    const view = render(panel({ mayAdd: false }));
    expect(view.queryByTestId('anesthesia-paper-add')).toBeNull();
    expect(view.getByTestId('anesthesia-paper-count')).toBeTruthy();
  });

  it('on a demo a plain line stands where the button would be', () => {
    mockDemo = true;
    const view = render(panel());
    expect(view.queryByTestId('anesthesia-paper-add')).toBeNull();
    expect(view.getByTestId('anesthesia-paper-demo').props.children).toBe(webWords.PAPER_PAGES_DEMO_LINE);
  });
});

describe('adding a page', () => {
  it('asks camera or library, and hands the photo on with its patient, its case and whether the phone is online', async () => {
    const view = render(panel());
    const asked = await addFrom(view, 'Choose from the photo library');
    expect(asked.title).toBe('Add a photo of the paper record');
    expect(asked.labels).toEqual(['Take a photo', 'Choose from the photo library', 'Cancel']);
    expect(mockWork.pickPaperPagePhotos).toHaveBeenCalledWith('library');
    expect(mockWork.addPaperPage).toHaveBeenCalledWith({
      db: mockService,
      patientId: 'patient-1',
      caseId: 'case-7',
      photo: { uri: 'file:///tmp/page.jpg', fileName: 'page.jpg' },
      online: true,
    });
    await addFrom(view, 'Take a photo');
    expect(mockWork.pickPaperPagePhotos).toHaveBeenLastCalledWith('camera');
  });

  it('without a connection hands it on as offline, and shows it as waiting once the queue has it', async () => {
    mockOnline = false;
    const view = render(panel());
    expect(view.queryByTestId('anesthesia-paper-waiting')).toBeNull();
    await addFrom(view, 'Take a photo');
    expect(mockWork.addPaperPage.mock.calls[0][0]).toMatchObject({ caseId: 'case-7', online: false });
    // The queue now holds the page (with another case's page, which is not shown here).
    mockQueueRows = [queued('q1'), queued('q2', null, 'case-8')];
    view.rerender(panel());
    expect(view.getByTestId('anesthesia-paper-waiting')).toBeTruthy();
    expect(view.getByText('1 photo will upload when the phone is online')).toBeTruthy();
    // It is not counted as a page of the record yet.
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe(webWords.NO_PAPER_PAGE);
    // Uploaded: the queue row is gone and the sync has brought the page.
    mockQueueRows = [];
    mockPageRows = [pageRow('a', '2026-12-29 14:05:00.000Z')];
    view.rerender(panel());
    expect(view.queryByTestId('anesthesia-paper-waiting')).toBeNull();
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe('Paper pages: 1, kept in the chart');
    await waitFor(() => expect(mockWork.paperPageAddresses).toHaveBeenCalled());
  });

  it('shows a page the server took at once, before the sync brings its row', async () => {
    mockWork.addPaperPage.mockResolvedValueOnce({
      kind: 'uploaded',
      signedUrl: 'https://files.example.org/new',
      page: { id: 'media-9', url: 'prod/patient-media/new.jpg', uploadedAt: '2026-12-29T14:20:00.000Z', contentType: 'image/jpeg', source: PAPER_PAGE_SOURCE, caseId: 'case-7' },
    });
    const view = render(panel());
    await addFrom(view, 'Take a photo');
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe('Paper pages: 1, kept in the chart');
    // The sync delivers the same page: it is still one page.
    mockPageRows = [pageRow('media-9', '2026-12-29 14:20:01.000Z', { url: 'prod/patient-media/new.jpg' })];
    view.rerender(panel());
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe('Paper pages: 1, kept in the chart');
  });

  it('shows what the server refuses with the server\'s sentence', async () => {
    mockWork.addPaperPage.mockResolvedValueOnce({ kind: 'refused', message: 'The server says no, in its own words.' });
    const view = render(panel());
    await addFrom(view, 'Take a photo');
    expect(view.getByTestId('anesthesia-paper-error').props.children).toBe('The server says no, in its own words.');
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe(webWords.NO_PAPER_PAGE);
  });

  it('adds nothing when the person backs out of the camera', async () => {
    mockWork.pickPaperPagePhotos.mockResolvedValueOnce([]);
    const view = render(panel());
    await addFrom(view, 'Take a photo');
    expect(mockWork.addPaperPage).not.toHaveBeenCalled();
  });

  it('a page refused later stays, with the server\'s sentence, until it is discarded', async () => {
    mockQueueRows = [queued('q1', 'Not Found'), queued('q2')];
    const view = render(panel());
    expect(view.getByText("1 photo couldn't be uploaded: Not Found")).toBeTruthy();
    expect(view.getByText('1 photo will upload when the phone is online')).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-paper-discard'));
    });
    expect(mockWork.discardRefusedPaperPages).toHaveBeenCalledTimes(1);
    const [db, pages] = mockWork.discardRefusedPaperPages.mock.calls[0] as unknown as [unknown, { id: string }[]];
    expect(db).toBe(mockService);
    expect(pages.map((p) => p.id)).toEqual(['q1']);
  });
});

describe('opening a page', () => {
  it('opens it in the full-screen viewer with its name and its line', async () => {
    mockPageRows = [pageRow('a', '2026-12-29 14:05:00.000Z'), pageRow('b', '2026-12-29 15:30:00.000Z')];
    const view = render(panel({ signedAt: SIGNED_AT }));
    expect(view.queryByTestId('paper-viewer')).toBeNull();
    await waitFor(() => expect(view.getByLabelText('Open paper page 2 of 2').props.accessibilityState).toEqual({ disabled: false }));
    fireEvent.press(view.getByLabelText('Open paper page 2 of 2'));
    expect(view.getByTestId('paper-viewer-item').props.children).toBe('Paper page 2 https://files.example.org/prod/patient-media/b.jpg');
    expect(view.getByTestId('paper-viewer-count').props.children).toBe('2');
    expect(view.getByText(/^Page 2 · Added .+, after the record was signed$/)).toBeTruthy();
  });

  it('a page with no address yet (no connection, nothing cached) shows its line and cannot be opened', async () => {
    mockOnline = false;
    mockWork.paperPageAddresses.mockResolvedValue(null as never);
    mockPageRows = [pageRow('a', '2026-12-29 14:05:00.000Z')];
    const view = render(panel());
    await waitFor(() => expect(mockWork.paperPageAddresses).toHaveBeenCalled());
    expect(view.getByLabelText('Open paper page 1 of 1').props.accessibilityState).toEqual({ disabled: true });
    expect(view.getByText(/^Added /)).toBeTruthy();
    fireEvent.press(view.getByLabelText('Open paper page 1 of 1'));
    expect(view.queryByTestId('paper-viewer')).toBeNull();
  });
});

// For the languages. The catalog is a stand-in written for the test, not a translation.
describe('the panel in another language', () => {
  afterEach(() => setActiveI18n(null));

  const german = () =>
    setLanguage('de', {
      'Paper pages': 'ZZ Papierseiten',
      'No paper page is attached to this case.': 'ZZ keine Seite',
      "Photos of a paper record, kept with the chart's photos. Nothing is read out of a picture.": 'ZZ Hinweis',
      'Add a photo of the paper record': 'ZZ Foto dazu',
      'Take a photo': 'ZZ Kamera',
      'Choose from the photo library': 'ZZ Mediathek',
      'Paper pages cannot be added on the demo: no file is uploaded here.': 'ZZ Demo',
      'The page could not be added.': 'ZZ ging nicht',
      "Discard the pages that couldn't be uploaded": 'ZZ verwerfen',
      // Rows for two sentences a server could send: they must not be used on what the server said.
      'The server says no, in its own words.': 'ZZ NEIN',
      'Only clinicians can add to an anesthesia record. This account can read it.': 'ZZ NUR LESEN',
    });

  it('draws its own words in the language, each through its mark', async () => {
    german();
    const view = render(panel());
    expect(view.getByText('ZZ Papierseiten')).toBeTruthy();
    expect(view.getByTestId('anesthesia-paper-count').props.children).toBe('ZZ keine Seite');
    expect(view.getByText('ZZ Hinweis')).toBeTruthy();
    expect(view.getByText('ZZ Foto dazu')).toBeTruthy();
    const asked = await addFrom(view, 'ZZ Kamera');
    expect(asked.title).toBe('ZZ Foto dazu');
    expect(asked.labels.slice(0, 2)).toEqual(['ZZ Kamera', 'ZZ Mediathek']);
    // What the phone hands on is not a word: the camera, as asked.
    expect(mockWork.pickPaperPagePhotos).toHaveBeenCalledWith('camera');
  });

  it('draws the demo line in the language', () => {
    german();
    mockDemo = true;
    expect(render(panel()).getByTestId('anesthesia-paper-demo').props.children).toBe('ZZ Demo');
  });

  it('shows what the server refuses as the server said it, whatever the language', async () => {
    german();
    for (const sentence of ['The server says no, in its own words.', 'Only clinicians can add to an anesthesia record. This account can read it.']) {
      mockWork.addPaperPage.mockResolvedValueOnce({ kind: 'refused', message: sentence });
      const view = render(panel());
      await addFrom(view, 'ZZ Kamera');
      expect(view.getByTestId('anesthesia-paper-error').props.children).toBe(sentence);
      view.unmount();
    }
    // A page the server refused later: its sentence is inside the queue's line, as it came.
    mockQueueRows = [queued('q1', 'The server says no, in its own words.')];
    const view = render(panel());
    expect(view.getByTestId('anesthesia-paper-refused')).toBeTruthy();
    expect(view.getByText(/The server says no, in its own words\.$/)).toBeTruthy();
    expect(view.getByLabelText('ZZ verwerfen')).toBeTruthy();
  });

  it('says in the language that a page could not be added when nobody gave a sentence', async () => {
    german();
    mockWork.addPaperPage.mockRejectedValueOnce(new Error(''));
    const view = render(panel());
    await addFrom(view, 'ZZ Kamera');
    expect(view.getByTestId('anesthesia-paper-error').props.children).toBe('ZZ ging nicht');
  });
});

describe('the list of pages and the text size', () => {
  const atScale = (fontScale: number) =>
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 375, height: 667, scale: 2, fontScale });
  const itemStyle = (view: ReturnType<typeof render>, id: string) => StyleSheet.flatten(view.getByTestId(`anesthesia-paper-page-${id}`).props.style);
  afterEach(() => jest.restoreAllMocks());

  it('puts two pages to a row at the usual size, and one to a row from the stacking size on', async () => {
    mockPageRows = [pageRow('a', '2026-12-29 14:05:00.000Z'), pageRow('b', '2026-12-29 14:10:00.000Z')];
    atScale(1);
    const usual = render(panel());
    await waitFor(() => expect(mockWork.paperPageAddresses).toHaveBeenCalled());
    expect(itemStyle(usual, 'a').flexBasis).toBe('45%');
    usual.unmount();

    atScale(STACK_FONT_SCALE);
    const large = render(panel());
    await waitFor(() => expect(large.getByLabelText('Open paper page 2 of 2')).toBeTruthy());
    expect(itemStyle(large, 'a').flexBasis).toBe('100%');
    expect(itemStyle(large, 'b').flexBasis).toBe('100%');
  });

  it('keeps a page\'s picture small, whatever the row it has', async () => {
    mockPageRows = [pageRow('a', '2026-12-29 14:05:00.000Z')];
    atScale(1);
    const view = render(panel());
    await waitFor(() => expect(mockWork.paperPageAddresses).toHaveBeenCalled());
    const picture = StyleSheet.flatten(view.getByLabelText('Open paper page 1 of 1').props.style);
    expect(picture.maxWidth).toBe(220);
    // Four to three at its widest too: without the second limit the box came out 220 by 255.
    expect(picture.maxHeight).toBe(165);
    expect(picture.aspectRatio).toBe(4 / 3);
    expect(picture.width).toBe('100%');
  });
});

describe('the Summary', () => {
  const spinal = templateByKey('spinal')!;
  const facts = { initials: 'M.Q.', weight: { kg: 60, measuredAt: null }, allergies: 'No known allergies' };
  const shown = (over: Partial<PhoneCase> = {}): PhoneCase =>
    ({ ...anesCase(), createdAt: new Date(at('14:00')).toISOString(), createdByName: 'Dr Test', signedAt: null, signedByName: null, skippedSteps: [], ...over }) as unknown as PhoneCase;
  const summary = (paperPages: React.ReactNode | undefined, over: Partial<PhoneCase> = {}) => (
    <SummaryView
      anesCase={shown(over)}
      template={spinal}
      templateIsDraft
      staff={[]}
      record={record({ events: [event('anesthesia_start', '14:00')] })}
      drugs={[]}
      afterNotes={[]}
      lines={[]}
      controlled={[]}
      controlledIsDraft
      unsent={[]}
      facts={facts}
      nowMs={at('14:20')}
      canChart
      onStrike={jest.fn(async () => {})}
      onReplace={jest.fn()}
      onSign={jest.fn(async () => {})}
      onControlledDrug={jest.fn()}
      onLateNote={jest.fn()}
      onSendAgain={jest.fn(async () => {})}
      paperPages={paperPages}
    />
  );
  const wordsOf = (view: ReturnType<typeof render>) => JSON.stringify(view.toJSON());

  it('draws the paper pages it is handed just above the signature, and nothing of them otherwise', () => {
    mockPageRows = [pageRow('a', '2026-12-29 14:05:00.000Z')];
    const withPages = render(summary(panel()));
    const drawn = wordsOf(withPages);
    expect(withPages.getByTestId('anesthesia-paper-count').props.children).toBe('Paper pages: 1, kept in the chart');
    expect(drawn.indexOf('anesthesia-paper-pages')).toBeGreaterThan(drawn.indexOf('anesthesia-record-lines'));
    expect(drawn.indexOf('anesthesia-paper-pages')).toBeLessThan(drawn.indexOf('anesthesia-sign-record'));
    withPages.unmount();

    const without = render(summary(undefined));
    expect(without.queryByTestId('anesthesia-paper-pages')).toBeNull();
    expect(wordsOf(without)).not.toContain('Paper pages');
  });

  it('with the record off, a Summary handed the panel draws no paper pages', () => {
    mockBetaFeatures = [];
    const view = render(summary(panel()));
    expect(view.queryByTestId('anesthesia-paper-pages')).toBeNull();
    expect(wordsOf(view)).not.toContain('Paper pages');
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('on a signed record the pages sit above the signature and can still be added', () => {
    const view = render(summary(panel({ signedAt: SIGNED_AT }), { status: 'signed', signedAt: SIGNED_AT, signedByName: 'Dr Test' } as Partial<PhoneCase>));
    const drawn = wordsOf(view);
    expect(drawn.indexOf('anesthesia-paper-pages')).toBeLessThan(drawn.indexOf('anesthesia-signed'));
    expect(view.getByTestId('anesthesia-paper-add')).toBeTruthy();
  });

  it('takes any part it is handed in that place', () => {
    const view = render(summary(<Text testID="handed-in">handed in</Text>));
    expect(view.getByTestId('handed-in')).toBeTruthy();
  });
});
