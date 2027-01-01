// The phone's Data Exchange copy (utils/admin/dataExchange.ts) against the web's files: the
// phone can't import apps/web, so this holds the statuses, kinds, limits and sentences equal.
// A web change to one of them fails here: change the phone's copy in the same commit.
import { readFileSync } from 'fs';
import { join } from 'path';
import * as phone from '../dataExchange';

const web = join(__dirname, '../../../../../web');
const read = (p: string) => readFileSync(join(web, p), 'utf8');

const types = read('lib/fhir/jobs/types.ts');
const api = read('lib/fhir/jobs/api.ts');
const ids = read('lib/fhir/import/ids.ts');
const display = read('components/adminDashboard/sections/data-exchange/jobDisplay.ts');
const panels = [
  'ImportPanel.tsx',
  'ExportAllPanel.tsx',
  'PastRunsPanel.tsx',
  'PeoplePanel.tsx',
  'parts.tsx',
  'DataExchangeView.tsx',
]
  .map(f => read(`components/adminDashboard/sections/data-exchange/${f}`))
  .join('\n')
  // JSX splits long sentences over lines; compare with single spaces.
  .replace(/\s+/g, ' ');

function quotedList(source: string, name: string): string[] {
  const m = new RegExp(`${name}[^=]*=\\s*\\[([^\\]]*)\\]`).exec(source);
  if (!m) throw new Error(`${name} not found`);
  return [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
}

describe('Data Exchange: phone and web say the same', () => {
  it('job kinds, statuses and steppable statuses', () => {
    expect([...phone.FHIR_JOB_KINDS]).toEqual(quotedList(types, 'FHIR_JOB_KINDS'));
    expect([...phone.FHIR_JOB_STATUSES]).toEqual(quotedList(types, 'FHIR_JOB_STATUSES'));
    expect([...phone.STEPPABLE_STATUSES]).toEqual(quotedList(types, 'STEPPABLE_STATUSES'));
  });

  it('the upload limit and how long files are kept', () => {
    expect(api).toContain('maxFileBytes: 200 * 1024 * 1024');
    expect(phone.IMPORT_LIMITS.maxFileBytes).toBe(200 * 1024 * 1024);
    expect(api).toContain(`UPLOAD_RETENTION_DAYS = ${phone.UPLOAD_RETENTION_DAYS}`);
    expect(ids).toContain('FILE_SOURCE_SYSTEM = "urn:firstline:fhir-file"');
  });

  it('record type names and order', () => {
    for (const t of ['Patient', 'Condition', 'Procedure', 'MedicationRequest', 'PatientFile', 'Encounter']) {
      expect(display).toContain(`${t}: "${phone.typeLabel(t)}"`);
    }
    expect(quotedList(display, 'TYPE_ORDER').sort(phone.compareTypes)).toEqual(quotedList(display, 'TYPE_ORDER'));
  });

  it('the words the phone shows are the web section words', () => {
    const sentences = [
      'Reading the file and comparing it with the charts here. Nothing is saved yet.',
      'Fetching records from OpenEMR and comparing them with the charts here. Nothing is saved yet.',
      'Cancelled before importing. Nothing was saved.',
      'Patients and records this import added are removed. Anything someone has edited since is kept, and the report says what was kept.',
      'These patients have the same name and date of birth as a chart already here. Nothing merges unless you choose it.',
      'Different person: make a new chart',
      'Same person: add to the existing chart',
      'Left for another admin: the other admins got a notice. Any admin can still decide here.',
      'Leave for another admin',
      'Upload and preview',
      'Every chart as FHIR files, one file per record type (NDJSON). The files hold patient data: keep them as safe as paper charts, and delete them when you are done.',
      'The export finished with no records.',
      'Exports, imports, pulls and sends on this server, newest first.',
      'Their names stay on the records they wrote.',
      'Nobody yet. People appear here after an import.',
      'Why some records were skipped or failed',
      'Firstline has no place for these yet. A later import can pick them up.',
      'Records from the connected OpenEMR. You see what will happen before anything is saved.',
    ];
    for (const s of sentences) expect(`${s}: ${panels.includes(s)}`).toBe(`${s}: true`);
  });

  it('the shared helpers keep the web wording', () => {
    expect(panels).toContain('Everything in this file is already here. Importing adds nothing.');
    expect(display).toContain('Every phone that signs in downloads them');
    expect(display).toContain('The file is larger than');
    expect(display).toContain('Choose a .json, .ndjson, .ndjson.gz or .zip file.');
    expect(display).toContain('The chart you chose to add to was kept.');
  });
});
