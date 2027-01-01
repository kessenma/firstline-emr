// Data Exchange on the phone (admin parity M6f), the whole section against a stand-in server:
// a run moves only while the section is in front and stops on a failed step until Try again;
// a picked file is checked, uploaded with progress and lands on the preview; possible
// duplicates are decided and sent with Import; undo asks first; the export's files go to the
// share path; a demo shows the runs with every action locked.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.setTimeout(30_000);

jest.mock('../../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 't' } }));
jest.mock('../../../../../config', () => ({
  getApiUrl: (p = '') => `https://clinic.example.test/api${p}`,
  getBaseUrl: () => 'https://clinic.example.test',
}));
jest.mock('../../../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));
jest.mock('../../../../../hooks/useInFront', () => {
  const state = { inFront: true };
  return { __state: state, useInFront: () => state.inFront };
});
jest.mock('../../../../../utils/admin/pickImportFile', () => ({ pickImportFile: jest.fn() }));
jest.mock('../../../../../utils/admin/dataExchangeDownload', () => ({
  downloadExportFile: jest.fn(async () => ({ ok: true, how: 'shared' })),
}));
jest.mock('../../../../../utils/admin/dataExchangeApi', () => ({
  listJobs: jest.fn(),
  startExportAll: jest.fn(),
  stepJob: jest.fn(),
  confirmImport: jest.fn(),
  cancelJob: jest.fn(),
  undoImport: jest.fn(),
  handOver: jest.fn(),
  listPractitioners: jest.fn(async () => ({ ok: true, data: [] })),
  getConnection: jest.fn(async () => ({ ok: true, data: { configured: true, connection: null } })),
  startPull: jest.fn(),
  listMissions: jest.fn(async () => ({ ok: true, data: [{ id: 'm1', name: 'Amman 2026' }] })),
  uploadImportFile: jest.fn(),
}));

import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import type { JobView } from '../../../../../utils/admin/dataExchange';
import DataExchangeView from '../DataExchangeView';

const api = jest.requireMock('../../../../../utils/admin/dataExchangeApi');
const inFront = jest.requireMock('../../../../../hooks/useInFront').__state;
const { pickImportFile } = jest.requireMock('../../../../../utils/admin/pickImportFile');
const { downloadExportFile } = jest.requireMock('../../../../../utils/admin/dataExchangeDownload');

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (demo = false) =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <DataExchangeView demo={demo} />
      </ThemeProvider>
    </SafeAreaProvider>,
  );

function job(over: Partial<JobView>): JobView {
  return {
    id: 'j1',
    kind: 'import_file',
    status: 'running',
    counts: {},
    report: null,
    fileName: 'charts.ndjson',
    fileSize: 2048,
    error: null,
    steps: 0,
    createdById: 'u1',
    createdByName: 'Amira Haddad',
    createdAt: '2026-12-01T10:00:00.000Z',
    startedAt: null,
    finishedAt: null,
    needsStep: true,
    ...over,
  };
}

const preview = job({
  status: 'awaiting_confirmation',
  needsStep: false,
  report: {
    byType: { Patient: { new: 2, matched: 0, possibleDuplicate: 1, changedHereKept: 0, skipped: [], failed: [] } },
    possibleDuplicates: [
      { incomingKey: 'p0', existingPatientId: 'x', incomingLabel: 'Patient 1 in the file: O. K., born 1990', existingLabel: 'record no. 000068' },
    ],
  },
});
const done = job({
  status: 'done',
  needsStep: false,
  finishedAt: '2026-12-01T10:05:00.000Z',
  report: { byType: { Patient: { new: 2, matched: 0, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [] } } },
});

beforeEach(() => {
  jest.clearAllMocks();
  inFront.inFront = true;
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('stepping', () => {
  it('moves a run while in front, says to keep it open, and stops at the preview', async () => {
    api.listJobs.mockResolvedValue({ ok: true, data: [job({})] });
    api.stepJob
      .mockResolvedValueOnce({ ok: true, data: job({ steps: 1 }) })
      .mockResolvedValueOnce({ ok: true, data: preview });
    const screen = wrap();
    expect(await screen.findByTestId('dx-keep-open')).toBeTruthy();
    await screen.findByTestId('dx-preview', {}, { timeout: 5000 });
    expect(api.stepJob).toHaveBeenCalledTimes(2);
    expect(api.stepJob).toHaveBeenCalledWith('j1');
    expect(screen.queryByTestId('dx-keep-open')).toBeNull();
    expect(screen.getByText('Patient 1 in the file: O. K., born 1990')).toBeTruthy();
  });

  it('does not step while the app or the tab is not in front: the run reads Paused', async () => {
    inFront.inFront = false;
    api.listJobs.mockResolvedValue({ ok: true, data: [job({})] });
    const screen = wrap();
    expect((await screen.findAllByText('Paused')).length).toBeGreaterThan(0);
    await act(async () => {
      await new Promise(r => setTimeout(r, 400));
    });
    expect(api.stepJob).not.toHaveBeenCalled();
    expect(screen.getAllByText('Open this section to continue.').length).toBeGreaterThan(0);
  });

  it('a failed step stops the run until Try again', async () => {
    api.listJobs.mockResolvedValue({ ok: true, data: [job({})] });
    api.stepJob.mockResolvedValueOnce({ ok: false, status: 500, message: 'Something went wrong.' }).mockResolvedValue({ ok: true, data: preview });
    const screen = wrap();
    await screen.findByTestId('dx-import-retry', {}, { timeout: 5000 });
    expect(api.stepJob).toHaveBeenCalledTimes(1);
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-import-retry'));
    });
    await screen.findByTestId('dx-preview', {}, { timeout: 5000 });
    expect(api.stepJob).toHaveBeenCalledTimes(2);
  });
});

describe('import', () => {
  it('checks the picked file, uploads it with progress, then shows the preview', async () => {
    api.listJobs.mockResolvedValue({ ok: true, data: [] });
    pickImportFile.mockResolvedValueOnce({ uri: 'file:///x/a.pdf', name: 'a.pdf', size: 10 });
    const screen = wrap();
    const target = await screen.findByTestId('dx-choose-file');
    await act(async () => {
      fireEvent.press(target);
    });
    expect(screen.getByTestId('dx-pick-problem').props.children).toBe('Choose a .json, .ndjson, .ndjson.gz or .zip file.');

    let finish: (v: unknown) => void = () => {};
    let progress: (sent: number, total: number) => void = () => {};
    api.uploadImportFile.mockImplementation((_f: unknown, _m: unknown, onProgress: typeof progress) => {
      progress = onProgress;
      return { done: new Promise(r => (finish = r)), cancel: jest.fn() };
    });
    pickImportFile.mockResolvedValueOnce({ uri: 'file:///x/charts.ndjson', name: 'charts.ndjson', size: 4 * 1024 * 1024 });
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-choose-file'));
    });
    expect(screen.getByTestId('dx-picked').props.children).toBe('charts.ndjson · 4 MB');
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-mission-toggle'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-mission-m1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-upload'));
    });
    expect(api.uploadImportFile.mock.calls[0][1]).toBe('m1');
    await act(async () => progress(1024 * 1024, 4 * 1024 * 1024));
    expect(screen.getByText('Uploading 1 MB of 4 MB · 25%')).toBeTruthy();
    await act(async () => finish({ ok: true, data: preview }));
    expect(await screen.findByTestId('dx-preview')).toBeTruthy();
  });

  it('sends the duplicate decisions with Import', async () => {
    api.listJobs.mockResolvedValue({ ok: true, data: [preview] });
    api.confirmImport.mockResolvedValue({ ok: true, data: job({ status: 'applying', needsStep: false }) });
    const screen = wrap();
    const target = await screen.findByTestId('dx-dup-0-merge');
    await act(async () => {
      fireEvent.press(target);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-confirm'));
    });
    expect(api.confirmImport).toHaveBeenCalledWith('j1', [{ incomingKey: 'p0', decision: 'merge' }]);
  });

  it('undo asks first, and Cancel sends nothing', async () => {
    api.listJobs.mockResolvedValue({ ok: true, data: [done] });
    api.undoImport.mockResolvedValue({ ok: true, data: job({ status: 'undone', needsStep: false, report: { byType: {}, undo: { removed: { Patient: 2 }, kept: [], at: 'x' } } }) });
    const screen = wrap();
    // A finished import shows the file form until it is opened from Past runs, as on the web.
    const run = await screen.findByTestId('dx-run-j1');
    expect(screen.queryByTestId('dx-import-outcome')).toBeNull();
    expect(run.props.accessibilityLabel).toBe('Import, Done, open');
    await act(async () => {
      fireEvent.press(run);
    });
    expect(screen.getByTestId('dx-import-outcome').props.children).toBe('2 patients added.');
    // The run now shown above no longer offers to open itself.
    expect(screen.getByTestId('dx-run-j1').props.accessibilityLabel).toBe('Import, Done');
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-undo'));
    });
    await act(async () => {
      fireEvent.press(screen.getByText('Cancel'));
    });
    expect(api.undoImport).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-undo'));
    });
    await act(async () => {
      fireEvent.press(screen.getByText('Undo import'));
    });
    expect(api.undoImport).toHaveBeenCalledWith('j1');
    expect((await screen.findByTestId('dx-undone')).props.children).toBe('Removed: Patients 2');
  });
});

describe('export', () => {
  it('starts an export and hands each finished file to the share path', async () => {
    const finished = job({
      id: 'e1',
      kind: 'export_all',
      status: 'done',
      needsStep: false,
      fileName: null,
      report: { byType: {}, files: [{ resourceType: 'Patient', key: 'k', lines: 3 }] },
    });
    api.listJobs.mockResolvedValue({ ok: true, data: [finished] });
    api.startExportAll.mockResolvedValue({ ok: true, data: job({ id: 'e2', kind: 'export_all', status: 'queued', needsStep: false }) });
    const screen = wrap();
    const target = await screen.findByTestId('dx-download-Patient');
    await act(async () => {
      fireEvent.press(target);
    });
    expect(downloadExportFile).toHaveBeenCalledWith('e1', 'Patient');
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-export'));
    });
    expect(api.startExportAll).toHaveBeenCalled();
  });
});

describe('OpenEMR', () => {
  it('sign-in is a row to the web; a connected server can be pulled from', async () => {
    api.listJobs.mockResolvedValue({ ok: true, data: [] });
    api.getConnection.mockResolvedValueOnce({
      ok: true,
      data: {
        configured: true,
        connection: {
          baseUrl: 'https://emr.example.org',
          serverSoftware: 'OpenEMR',
          serverVersion: '8.6.0',
          pull: { clientId: 'c', lastPullAt: null },
          send: { clientId: 's', signedIn: false, signedInAs: null, lastSendAt: null },
          lastOkAt: null,
          lastError: null,
        },
      },
    });
    api.startPull.mockResolvedValue({ ok: true, data: job({ id: 'p1', kind: 'pull', status: 'queued', needsStep: false, fileName: null }) });
    const screen = wrap();
    expect(await screen.findByText('Sign in to OpenEMR on the web first')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-pull'));
    });
    expect(api.startPull).toHaveBeenCalledWith(null);
    expect((await screen.findAllByText('Pull from OpenEMR')).length).toBeGreaterThan(0);
  });
});

describe('demo', () => {
  it('shows the runs with every action locked', async () => {
    api.listJobs.mockResolvedValue({ ok: true, data: [preview] });
    const screen = wrap(true);
    expect(await screen.findByTestId('dx-demo-note')).toBeTruthy();
    for (const id of ['dx-confirm', 'dx-preview-cancel', 'dx-hand-over', 'dx-export']) {
      expect(screen.getByTestId(id).props.accessibilityState?.disabled).toBe(true);
    }
    await act(async () => {
      fireEvent.press(screen.getByTestId('dx-confirm'));
    });
    expect(api.confirmImport).not.toHaveBeenCalled();
  });
});
