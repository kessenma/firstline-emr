// Legal Documents on the phone (admin parity M6d): the list with each language's state, the
// full-screen editor with its Preview tab, and Publish, which asks first and sends "ask people
// to agree again" for a staff document. Leaving with unsaved typing asks too.
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('../../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'admin-token' } }));
jest.mock('../../../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
jest.mock('../../../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));
// The shared form layout pulls in the bottom sheet and reanimated; a plain stand-in keeps what
// this test reads (header, body, the error line, footer).
jest.mock('../../../../form/FormLayout', () => {
  const { View, Text } = require('react-native');
  return {
    FormLayout: (p: {
      children: React.ReactNode;
      header?: React.ReactNode;
      footer?: React.ReactNode;
      error?: string | null;
    }) => (
      <View>
        {p.header}
        {p.children}
        {p.error ? <Text testID="form-error">{p.error}</Text> : null}
        {p.footer}
      </View>
    ),
  };
});
jest.mock('@shopify/flash-list', () => {
  const { View } = require('react-native');
  return {
    FlashList: (props: { data: unknown[]; renderItem: (a: { item: unknown; index: number }) => React.ReactNode }) => (
      <View>
        {props.data.map((item, index) => (
          <View key={index}>{props.renderItem({ item, index })}</View>
        ))}
      </View>
    ),
  };
});

import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import LegalDocumentsView from '../LegalDocumentsView';

const BASE = 'https://clinic.example.test/api';
const fetchMock = jest.fn();

function answer(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  });
}

const summary = (kind: string, language: string, over: Record<string, unknown> = {}) => ({
  kind,
  language,
  status: 'not_started',
  currentVersion: null,
  effectiveAt: null,
  draftChanged: false,
  olderThanBase: false,
  translationChecked: true,
  detailsChanged: false,
  ...over,
});

const LIST = {
  documents: [
    summary('staff_terms', 'English', { status: 'published', currentVersion: 1, effectiveAt: '2026-12-01T00:00:00.000Z' }),
    summary('staff_privacy', 'English'),
    summary('patient_agreement', 'English'),
    summary('patient_agreement', 'Arabic', { translationChecked: false }),
  ],
};

const DETAIL = {
  document: {
    kind: 'staff_terms',
    language: 'English',
    draftMarkdown: '# Staff terms\n\n## Who we are\n\n{{org.name}} runs this server.',
    draftCheckboxes: [],
    templateId: null,
    translationChecked: true,
    translationCheckedBy: null,
    translationCheckedAt: null,
    updatedAt: '2026-12-29T08:05:00.000Z',
    updatedBy: 'Amira',
    currentVersionId: 'v1',
    versions: [
      {
        id: 'v1',
        version: 1,
        effectiveAt: '2026-12-01T00:00:00.000Z',
        publishedAt: '2026-12-01T10:00:00.000Z',
        publishedBy: 'Amira',
        requiresReacceptance: false,
        translationChecked: true,
        agreements: 3,
      },
    ],
    basePublished: true,
  },
  values: { 'org.name': 'Amman Surgical' },
};

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const show = (demo = false) =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <LegalDocumentsView demo={demo} />
      </ThemeProvider>
    </SafeAreaProvider>,
  );

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

async function openStaffTerms() {
  fetchMock.mockReturnValueOnce(answer(200, LIST));
  const view = show();
  await view.findByTestId('admin-legal-documents');
  fetchMock.mockReturnValueOnce(answer(200, DETAIL));
  fireEvent.press(view.getByTestId('legal-open-staff_terms-English'));
  await view.findByTestId('legal-markdown');
  return view;
}

describe('LegalDocumentsView', () => {
  it('lists each document with where it shows and each language with its state', async () => {
    fetchMock.mockReturnValueOnce(answer(200, LIST));
    const view = show();
    await view.findByTestId('admin-legal-documents');
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/admin/GET/legal-documents`);
    expect(view.getByText('Staff terms of service')).toBeTruthy();
    expect(view.getByText('The intake form, before the patient submits. Patients tick its checkboxes.')).toBeTruthy();
    expect(view.getByText('Published v1 · 2026-12-01')).toBeTruthy();
    expect(view.getByText('Translation not checked')).toBeTruthy();
    expect(view.getByTestId('legal-open-staff_terms-English').props.accessibilityLabel).toBe(
      'Edit Staff terms of service, English',
    );
    expect(view.getByTestId('legal-open-staff_privacy-English').props.accessibilityLabel).toBe(
      'Start Staff privacy policy, English',
    );
  });

  it('opens the draft full screen, with a preview of what readers get and the versions', async () => {
    const view = await openStaffTerms();
    expect(fetchMock.mock.calls[1][0]).toBe(`${BASE}/admin/GET/legal-documents?kind=staff_terms&language=English`);
    expect(view.getByTestId('legal-markdown').props.value).toContain('{{org.name}} runs this server.');
    fireEvent.press(view.getByText('Preview'));
    expect(view.getByTestId('legal-preview')).toBeTruthy();
    expect(view.getByText('Amman Surgical runs this server.')).toBeTruthy();
    fireEvent.press(view.getByText('Versions'));
    expect(view.getByTestId('legal-version-1')).toBeTruthy();
    expect(view.getByText(/3 staff agreements/)).toBeTruthy();
  });

  it('publishes a staff document only after the confirm, asking staff to agree again when chosen', async () => {
    const view = await openStaffTerms();
    fireEvent.changeText(view.getByTestId('legal-markdown'), '# Staff terms v2\n\n## Who we are\n\nText.');
    fireEvent.press(view.getByTestId('legal-publish'));
    await view.findByTestId('legal-publish-dialog');
    // Nothing is sent until the admin confirms.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fireEvent.press(view.getByTestId('legal-reaccept-yes'));
    fireEvent.changeText(view.getByTestId('legal-effective-date'), '2027-01-05');
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true }))
      .mockReturnValueOnce(answer(200, { ok: true, version: 2, versionId: 'v2' }))
      .mockReturnValueOnce(answer(200, DETAIL))
      .mockReturnValueOnce(answer(200, LIST));
    fireEvent.press(view.getByText('Publish'));
    await waitFor(() => expect(view.getByTestId('legal-notice').props.children).toBe('Published. Version 2 is now in use.'));
    const save = JSON.parse(fetchMock.mock.calls[2][1].body);
    const publish = JSON.parse(fetchMock.mock.calls[3][1].body);
    expect(save).toMatchObject({ action: 'save', markdown: '# Staff terms v2\n\n## Who we are\n\nText.' });
    expect(publish).toEqual({
      kind: 'staff_terms',
      language: 'English',
      action: 'publish',
      effectiveAt: '2027-01-05T00:00:00.000Z',
      requiresReacceptance: true,
      confirmUnchecked: false,
    });
  });

  it('keeps the reasons of a refused publish in sight above the buttons', async () => {
    const view = await openStaffTerms();
    fireEvent.press(view.getByTestId('legal-publish'));
    await view.findByTestId('legal-publish-dialog');
    fetchMock.mockReturnValueOnce(
      answer(400, {
        message: "This document can't be published yet.",
        problems: ['Fill in Contact email in the organization profile first.'],
      }),
    );
    fireEvent.press(view.getByText('Publish'));
    await waitFor(() =>
      expect(view.getByTestId('form-error').props.children).toBe(
        "Not published: This document can't be published yet.\n• Fill in Contact email in the organization profile first.",
      ),
    );
    expect(view.queryByTestId('legal-publish-dialog')).toBeNull();
  });

  it('asks before leaving with unsaved typing', async () => {
    const view = await openStaffTerms();
    fireEvent.changeText(view.getByTestId('legal-markdown'), '# Changed');
    fireEvent.press(view.getByTestId('legal-editor-close'));
    await view.findByText('Leave without saving?');
    expect(view.getByTestId('legal-editor')).toBeTruthy();
    fireEvent.press(view.getByText('Leave'));
    await waitFor(() => expect(view.queryByTestId('legal-editor')).toBeNull());
  });

  it('lets a demo read the documents, not change them', async () => {
    fetchMock.mockReturnValueOnce(answer(200, LIST));
    const view = show(true);
    await view.findByTestId('admin-legal-documents');
    fetchMock.mockReturnValueOnce(answer(200, DETAIL));
    fireEvent.press(view.getByTestId('legal-open-staff_terms-English'));
    const field = await view.findByTestId('legal-markdown');
    expect(field.props.editable).toBe(false);
    fireEvent.press(view.getByTestId('legal-publish'));
    expect(view.queryByTestId('legal-publish-dialog')).toBeNull();
  });
});
