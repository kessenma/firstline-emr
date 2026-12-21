// The Stanford Emergency Manual as it sits in the repository (plan D19): the file is Stanford's,
// byte for byte, and the app says whose it is. These fail when somebody edits, re-saves or
// swaps the PDF without noticing, or lets the words drift from what Stanford asks for.
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  EMERGENCY_MANUAL,
  EMERGENCY_MANUAL_CREDIT,
  EMERGENCY_MANUAL_CREDITS,
  EMERGENCY_MANUAL_FILE,
  EMERGENCY_MANUAL_LABEL,
  EMERGENCY_MANUAL_LICENCE_LINE,
  EMERGENCY_MANUAL_NOT_OURS,
  isWebLink,
  manualPageLine,
  manualStartPage,
} from '../anesthesia/emergencyManual';

const MOBILE = path.join(__dirname, '..', '..', '..');
const FOLDER = path.join(MOBILE, 'src', 'assets', 'stanford-emergency-manual');
const REPO = path.join(MOBILE, '..', '..');

describe("Stanford's file", () => {
  const bytes = fs.readFileSync(path.join(FOLDER, EMERGENCY_MANUAL_FILE.name));

  it('is byte for byte the file Stanford publishes (SHA-256 and size as recorded)', () => {
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(EMERGENCY_MANUAL_FILE.sha256);
    expect(bytes.length).toBe(EMERGENCY_MANUAL_FILE.bytes);
    expect(EMERGENCY_MANUAL_FILE.sha256).toBe('e997e631d933e8a0df6d81208448409675004aed26e7ee4a70dabc74828aa2e1');
  });

  it('is a PDF, from Stanford’s own server', () => {
    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(EMERGENCY_MANUAL_FILE.source).toBe('http://web.stanford.edu/dept/anesthesia/em/SEM_interactive.pdf');
    expect(EMERGENCY_MANUAL_FILE.downloadedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('sits in a folder of its own with nothing but its notice', () => {
    expect(fs.readdirSync(FOLDER).sort()).toEqual(['README.md', EMERGENCY_MANUAL_FILE.name].sort());
  });

  it('the folder’s notice says whose it is, the licence, where it came from, and the same hash', () => {
    const readme = fs.readFileSync(path.join(FOLDER, 'README.md'), 'utf8');
    const flat = readme.replace(/\n> ?/g, ' ').replace(/\s+/g, ' ');
    expect(readme).toContain(EMERGENCY_MANUAL_FILE.sha256);
    expect(readme).toContain(EMERGENCY_MANUAL_FILE.bytes.toLocaleString('en-US'));
    expect(readme).toContain(EMERGENCY_MANUAL_FILE.source);
    expect(readme).toContain(EMERGENCY_MANUAL.program);
    expect(readme).toContain(EMERGENCY_MANUAL.licenceFullName);
    expect(readme).toContain(EMERGENCY_MANUAL.licenceUrl);
    expect(readme).toContain(EMERGENCY_MANUAL.siteUrl);
    expect(readme).toContain(EMERGENCY_MANUAL.edition);
    expect(flat).toContain(EMERGENCY_MANUAL.citation);
    expect(readme).toMatch(/not covered by this repository's Apache-2\.0\s+licence/);
    expect(readme).toMatch(/Non-commercial use only/);
  });

  it('the repository’s NOTICE points at the folder and says it is not under the Apache licence', () => {
    const notice = fs.readFileSync(path.join(REPO, 'NOTICE'), 'utf8');
    expect(notice).toContain('apps/mobile/src/assets/stanford-emergency-manual/');
    expect(notice).toMatch(/not covered\s+by the Apache License/);
    expect(notice).toContain('CC BY-NC-ND 4.0');
  });
});

describe('what the app says about it', () => {
  it('the button says the same two words everywhere', () => {
    expect(EMERGENCY_MANUAL_LABEL).toBe('Emergency manual');
  });

  it('the credit names the title, the program, the edition, the licence and Stanford’s site', () => {
    expect(EMERGENCY_MANUAL_CREDIT).toBe(
      'Emergency Manual: Cognitive aids for perioperative crises, V4.4. Stanford Anesthesia Cognitive Aid Program.',
    );
    expect(EMERGENCY_MANUAL_LICENCE_LINE).toBe('Licence: CC BY-NC-ND 4.0. emergencymanual.stanford.edu');
    expect(EMERGENCY_MANUAL.licenceUrl).toBe('https://creativecommons.org/licenses/by-nc-nd/4.0/');
    expect(EMERGENCY_MANUAL.siteUrl).toBe('https://emergencymanual.stanford.edu/');
  });

  it('it says the manual is Stanford’s, unchanged, and not part of the record or its Beta review', () => {
    expect(EMERGENCY_MANUAL_NOT_OURS).toBe(
      "Stanford's manual, unchanged. It is not part of Firstline's anesthesia record or of its Beta review.",
    );
  });

  it('the citation is the one the manual’s own Publication Details page asks for', () => {
    expect(EMERGENCY_MANUAL.citation).toBe(
      'Stanford Anesthesia Cognitive Aid Program,* Emergency Manual: Cognitive aids for perioperative crises, Version 4, 2021. See http://emergencymanual.stanford.edu for latest version. Creative Commons BY-NC-ND (https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode). *Goldhaber-Fiebert SN, Austin N, Sultan E, Burian BK, Burden A, Howard SK, Gaba DM, Harrison TK.',
    );
    expect(EMERGENCY_MANUAL_CREDITS.licence).toContain('Non-commercial use only');
    expect(EMERGENCY_MANUAL_CREDITS.noEndorsement).toContain('Stanford does not endorse Firstline');
  });
});

describe('finding one’s way', () => {
  it('the page line comes from what the PDF reports', () => {
    expect(manualPageLine(3, 60)).toBe('Page 3 of 60');
    expect(manualPageLine(1, 0)).toBe('');
    expect(manualPageLine(99, 60)).toBe('Page 60 of 60');
    expect(manualPageLine(0, 60)).toBe('Page 1 of 60');
  });

  it('it opens on the remembered page, or the first', () => {
    expect(manualStartPage(17)).toBe(17);
    expect(manualStartPage(null)).toBe(1);
    expect(manualStartPage(undefined)).toBe(1);
    expect(manualStartPage(0)).toBe(1);
    expect(manualStartPage(2.5)).toBe(1);
  });

  it('only web addresses inside the PDF go to the browser', () => {
    expect(isWebLink('https://emergencymanual.stanford.edu/')).toBe(true);
    expect(isWebLink('http://emergencymanual.stanford.edu')).toBe(true);
    expect(isWebLink('mailto:someone@example.org')).toBe(false);
    expect(isWebLink('file:///etc/hosts')).toBe(false);
    expect(isWebLink(['java', 'script:alert(1)'].join(''))).toBe(false);
    expect(isWebLink(undefined)).toBe(false);
  });
});
