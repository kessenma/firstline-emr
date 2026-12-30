// Data Exchange on the phone (admin parity M6f): status words, which run the phone steps, the
// report as card lines, the summaries of past runs, file checks and the OpenEMR lines.
import {
  IMPORT_LIMITS,
  KEEP_OPEN_LINE,
  PAUSED_DETAIL,
  checkImportFile,
  connectionLines,
  countsLine,
  describeJob,
  exportFileName,
  formatBytes,
  importAddedNothing,
  importOutcome,
  largeImportWarning,
  mergedSummary,
  missionLine,
  nextJobToStep,
  notTakenLine,
  pickCurrentImport,
  previewLine,
  reasonLines,
  reportRowCells,
  reportRows,
  runSummary,
  shouldPoll,
  sourceLabel,
  uploadProgressText,
  type JobReport,
  type JobView,
} from '../dataExchange';

function job(over: Partial<JobView>): JobView {
  return {
    id: 'j1',
    kind: 'import_file',
    status: 'running',
    counts: {},
    report: null,
    fileName: 'charts.zip',
    fileSize: 1200,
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

const report: JobReport = {
  byType: {
    Condition: { new: 4, matched: 1, possibleDuplicate: 0, changedHereKept: 0, skipped: [{ code: 'no_date', message: 'no start date', count: 2 }], failed: [] },
    Patient: { new: 2, matched: 3, possibleDuplicate: 1, changedHereKept: 0, skipped: [], failed: [] },
    Practitioner: { new: 1, matched: 0, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [{ code: 'x', message: 'no name', count: 1 }] },
  },
  notTaken: { Immunization: 4, Provenance: 9 },
};

describe('describeJob', () => {
  it('a run the phone moves says what it is doing; closed, it is paused with how to go on', () => {
    expect(describeJob(job({}), { live: true })).toEqual({ label: 'Reading the file', tone: 'working', paused: false });
    expect(describeJob(job({ status: 'applying' }), { live: true }).label).toBe('Importing');
    expect(describeJob(job({ kind: 'export_all' }), { live: true }).label).toBe('Exporting');
    expect(describeJob(job({ kind: 'pull', status: 'queued' }), { live: true }).label).toBe('Starting');
    expect(describeJob(job({}), { live: false })).toEqual({
      label: 'Paused',
      tone: 'attention',
      paused: true,
      detail: PAUSED_DETAIL,
    });
  });

  it('a failed step stops it; another window holding it is only watched', () => {
    expect(describeJob(job({}), { live: true, stoppedError: 'No connection' })).toMatchObject({
      label: 'Stopped',
      tone: 'bad',
      paused: true,
      detail: 'No connection',
    });
    expect(describeJob(job({ needsStep: false, kind: 'export_all' }), { live: false }).label).toBe(
      'Exporting in another window',
    );
  });

  it('ended runs and the review state', () => {
    expect(describeJob(job({ status: 'awaiting_confirmation' }), { live: true }).label).toBe('Ready to review');
    expect(describeJob(job({ status: 'awaiting_confirmation', handedOver: true }), { live: true }).label).toBe(
      'Waiting for an admin',
    );
    expect(describeJob(job({ status: 'failed', error: 'Unreadable file' }), { live: true })).toMatchObject({
      label: 'Failed',
      detail: 'Unreadable file',
    });
    expect(describeJob(job({ status: 'done' }), { live: true }).tone).toBe('good');
  });
});

describe('nextJobToStep', () => {
  const a = job({ id: 'a', needsStep: false });
  const b = job({ id: 'b', status: 'awaiting_confirmation', needsStep: false });
  const c = job({ id: 'c' });
  const d = job({ id: 'd', kind: 'api_export' });

  it('steps the first run that asks for it, only while live', () => {
    expect(nextJobToStep([a, b, c], {}, true)?.id).toBe('c');
    expect(nextJobToStep([a, b, c], {}, false)).toBeNull();
  });

  it('skips a stopped run and an API client export', () => {
    expect(nextJobToStep([d, c], { c: 'failed' }, true)).toBeNull();
  });

  it('polls only for runs another window moves', () => {
    expect(shouldPoll([a])).toBe(true);
    expect(shouldPoll([c, b])).toBe(false);
  });

  it('the keep-open line names leaving', () => {
    expect(KEEP_OPEN_LINE).toMatch(/leaving pauses it/);
  });
});

describe('pickCurrentImport', () => {
  const exportJob = job({ id: 'e', kind: 'export_all' });
  const waiting = job({ id: 'w', status: 'awaiting_confirmation', needsStep: false });
  const done = job({ id: 'd', status: 'done', needsStep: false });
  it('the pinned run, none for a new import, else the newest that still needs something', () => {
    expect(pickCurrentImport([exportJob, done, waiting], 'd', false)?.id).toBe('d');
    expect(pickCurrentImport([exportJob, waiting], null, true)).toBeNull();
    expect(pickCurrentImport([exportJob, done, waiting], null, false)?.id).toBe('w');
    expect(pickCurrentImport([exportJob, done], null, false)).toBeNull();
  });
});

describe('report', () => {
  it('rows in chart order with sums of reasons', () => {
    const rows = reportRows(report);
    expect(rows.map(r => r.label)).toEqual(['Patients', 'Problems', 'Staff']);
    expect(rows[1].skipped).toBe(2);
    expect(reportRowCells(rows[0], 'preview')[0]).toEqual({ label: 'New', value: 2 });
    expect(reportRowCells(rows[0], 'result')[0]).toEqual({ label: 'Added', value: 2 });
  });

  it('reason lines, types not taken, the preview line', () => {
    expect(reasonLines(report)).toEqual(['Skipped · Problems: no start date (2)', 'Failed · Staff: no name (1)']);
    expect(notTakenLine(report)).toBe('Provenance 9 · Immunizations 4');
    expect(previewLine(report)).toBe('7 new, 4 already here. Nothing is saved until you press Import.');
    const nothing: JobReport = { byType: { Patient: { new: 0, matched: 2, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [] } } };
    expect(previewLine(nothing)).toBe('Everything in this file is already here. Importing adds nothing.');
    expect(previewLine({ byType: {} })).toBeNull();
  });

  it('what an import added, merged and whether undo has anything to do', () => {
    expect(importOutcome(report)).toBe('2 patients and 4 records added, 2 skipped, 1 failed');
    expect(importOutcome({ byType: {} })).toBe('Nothing new added');
    expect(importAddedNothing({ byType: {} })).toBe(true);
    expect(importAddedNothing({ byType: {}, merged: { patients: 1, records: 3 } })).toBe(false);
    expect(mergedSummary({ byType: {}, merged: { patients: 1, records: 3 } })).toBe('3 records added to an existing chart');
  });

  it('counts and mission lines', () => {
    expect(countsLine({ Condition: 1200, Patient: 3, failed: 0 })).toBe('Patients 3 · Problems 1,200');
    expect(missionLine(null, [])).toBe('Mission for imported patients: none');
    expect(missionLine('m1', [{ id: 'm1', name: 'Amman 2026' }], 'pull')).toBe(
      'Mission for new patients from OpenEMR: Amman 2026',
    );
    expect(missionLine('gone', [])).toBe('Mission for imported patients: one that is no longer listed');
  });

  it('a big import warns, a very big one adds the stronger line', () => {
    expect(largeImportWarning(999)).toBeNull();
    expect(largeImportWarning(1000)?.strongLine).toBeNull();
    expect(largeImportWarning(5000)?.strongLine).toBe('This takes over a minute. Keep this section open.');
  });
});

describe('runSummary', () => {
  it('per kind', () => {
    expect(
      runSummary(job({ kind: 'export_all', status: 'done', report: { byType: {}, files: [{ resourceType: 'Patient', key: 'k', lines: 3 }, { resourceType: 'Condition', key: 'k2', lines: 4 }] } })),
    ).toBe('7 records in 2 files');
    expect(runSummary(job({ kind: 'export_all', counts: { Patient: 5 } }))).toBe('5 records so far');
    expect(runSummary(job({ status: 'cancelled' }))).toBe('Cancelled before importing');
    expect(runSummary(job({ status: 'done', report }))).toBe(importOutcome(report));
    expect(runSummary(job({ status: 'awaiting_confirmation', report }))).toBe('7 new, 4 already here, 2 skipped, 1 failed');
    expect(runSummary(job({ status: 'undone', report: { byType: {}, undo: { removed: { Patient: 2 }, kept: [], at: 'x' } } }))).toBe(
      'Undone: 2 removed',
    );
    expect(runSummary(job({ kind: 'send', counts: { patients: 4, patientsDone: 1, notReady: 1 } }))).toBe(
      '0 of 3 patients, 1 not ready',
    );
  });
});

describe('files', () => {
  it('refuses the wrong kind, an empty file and one over the route limit', () => {
    expect(checkImportFile({ name: 'a.pdf', size: 10 })).toBe('Choose a .json, .ndjson, .ndjson.gz or .zip file.');
    expect(checkImportFile({ name: 'a.json', size: 0 })).toBe('The file is empty.');
    expect(checkImportFile({ name: 'A.NDJSON.GZ', size: IMPORT_LIMITS.maxFileBytes + 1 })).toBe('The file is larger than 200 MB.');
    expect(checkImportFile({ name: 'a.zip', size: IMPORT_LIMITS.maxFileBytes })).toBeNull();
    expect(checkImportFile({ name: 'a.ndjson', size: null })).toBeNull();
  });

  it('progress words and sizes', () => {
    expect(uploadProgressText(0, 0)).toBe('Uploading…');
    expect(uploadProgressText(3 * 1024 * 1024, 12 * 1024 * 1024)).toBe('Uploading 3 MB of 12 MB · 25%');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });

  it('an export file name keeps letters and digits only', () => {
    expect(exportFileName('Patient')).toBe('Patient.ndjson');
    expect(exportFileName('../x')).toBe('x.ndjson');
    expect(exportFileName('..')).toBe('export.ndjson');
  });

  it('where a person came from', () => {
    expect(sourceLabel('urn:firstline:fhir-file')).toBe('A FHIR file');
    expect(sourceLabel('urn:firstline:fhir-file:organization:7')).toBe('A FHIR file');
    expect(sourceLabel('https://emr.example.org/apis/default/fhir')).toBe('emr.example.org');
    expect(sourceLabel('x', ' Hope Clinic ')).toBe('Hope Clinic');
  });
});

describe('connectionLines', () => {
  it('not set up, not connected, connected', () => {
    expect(connectionLines({ configured: false, connection: null }).title).toBe('OpenEMR is not set up on this server');
    expect(connectionLines({ configured: true, connection: null })).toMatchObject({ title: 'Not connected to OpenEMR', canPull: false });
    const answer = connectionLines({
      configured: true,
      connection: {
        baseUrl: 'https://emr.example.org',
        serverSoftware: 'OpenEMR',
        serverVersion: '8.6.0',
        pull: { clientId: 'c', lastPullAt: '2026-12-20T09:00:00.000Z' },
        send: { clientId: 's', signedIn: false, signedInAs: null, lastSendAt: null },
        lastOkAt: null,
        lastError: null,
      },
    });
    expect(answer).toEqual({
      title: 'Connected to OpenEMR',
      lines: ['https://emr.example.org · OpenEMR 8.6.0', 'Not signed in to send', 'Last pull 2026-12-20'],
      canPull: true,
    });
  });
});
