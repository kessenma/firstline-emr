// "Start here" on the phone: who gets one, and what it says (specialties plan, phase E1). The
// steps are the plan's exact words; they describe the app and carry no dose, advice or alarm.
import fs from 'fs';
import path from 'path';
import { ANESTHESIA_BETA_NOTE } from '@firstline/shared/beta-features';
import { EMERGENCY_MANUAL_LABEL } from '../../../utils/anesthesia/emergencyManual';
import {
  START_HERE_GUIDE_NOTE,
  START_HERE_INTRO,
  START_HERE_LABEL,
  linkFor,
  startHereContent,
  startHereKind,
} from '../startHereContent';
import { CLINICIAN } from '@firstline/shared/user';

const REPO = path.join(__dirname, '..', '..', '..', '..', '..', '..');
const on = { anesthesiaOn: true };
const off = { anesthesiaOn: false };

describe('who gets a Start here', () => {
  it('a Doctor account while the organization has the anesthesia record on', () => {
    expect(startHereKind({ accountType: CLINICIAN }, on)).toBe('anesthesia');
  });

  it('nobody while the switch is off', () => {
    expect(startHereKind({ accountType: CLINICIAN }, off)).toBeNull();
    expect(startHereKind({ accountType: 'Triage' }, off)).toBeNull();
  });

  it('not triage, not an account of no known type, not a signed-out phone', () => {
    expect(startHereKind({ accountType: 'Triage' }, on)).toBeNull();
    expect(startHereKind({ accountType: null }, on)).toBeNull();
    expect(startHereKind({}, on)).toBeNull();
    expect(startHereKind(null, on)).toBeNull();
    expect(startHereKind(undefined, on)).toBeNull();
  });
});

describe('the anesthesia steps', () => {
  const content = startHereContent('anesthesia');

  it('are the plan’s six steps and the three of the record’s second round, word for word and in order', () => {
    expect(content.steps.map((step) => step.text)).toEqual([
      "Open a patient's chart and find the Anesthesia record bar.",
      'Write the assessment before anesthesia.',
      'Start a case.',
      'Open the Theatre list and find "Asked for, no case yet".',
      'The local anesthetic check is off until an admin picks a limit table.',
      'Chart a short case.',
      'Chart a drip, where the patient went, and a photo of a paper record.',
      "Find a mission's Anesthesia settings.",
      'Emergency manual.',
    ]);
    expect(content.guide.label).toBe('Guide: Anesthesia record');
    expect(START_HERE_LABEL).toBe('Start here');
  });

  it('carry the Beta sentence exactly as the record does', () => {
    expect(content.beta).toBe(ANESTHESIA_BETA_NOTE);
    expect(content.beta).toBe('Built from research. Not yet reviewed by an anesthesiologist.');
    expect(content.title).toBe('Anesthesia record');
  });

  it('every step says where the thing is in the app', () => {
    for (const step of content.steps) {
      expect(step.where).toBeTruthy();
    }
    expect(new Set(content.steps.map((step) => step.key)).size).toBe(content.steps.length);
  });

  it('describe the app, not anesthesia: no number, no unit, no word of advice', () => {
    const words = [
      content.title,
      content.rowDescription,
      content.intro,
      START_HERE_INTRO,
      START_HERE_GUIDE_NOTE,
      content.guide.label,
      ...content.steps.flatMap((step) => [step.text, step.where ?? '', step.link?.type === 'tab' ? step.link.label : '']),
    ].join('\n');
    expect(words).not.toMatch(/\d/);
    expect(words).not.toMatch(/\b(mg|mcg|ml|kg|dose of|maximum|should|must|recommend\w*|give|inject\w*|alarm\w*|warn\w*)\b/i);
  });

  it('say that reading the page charts nothing', () => {
    expect(content.intro).toBe('Where things are in this app. Reading this page charts nothing.');
  });

  it('the manual’s step names the manual and opens it; nothing of the manual is written here', () => {
    const step = content.steps[content.steps.length - 1];
    expect(step.text).toBe(`${EMERGENCY_MANUAL_LABEL}.`);
    expect(step.link).toEqual({ type: 'emergency_manual' });
    // One sentence about where it opens, and that is all the page's own text about it.
    expect(step.where).toBe(
      "It opens from here, from the top of every chart's Info tab and from the top of an open case, without a connection.",
    );
    const source = fs.readFileSync(path.join(__dirname, '..', 'startHereContent.ts'), 'utf8');
    expect(source).not.toMatch(/Stanford|SEM_interactive/);
  });

  it('the first step leads to the Patient Dashboard for everyone', () => {
    expect(linkFor(content.steps[0], false)).toEqual({ type: 'tab', tab: 'Dashboard', label: 'Open the Patient Dashboard' });
    expect(linkFor(content.steps[0], true)).toEqual({ type: 'tab', tab: 'Dashboard', label: 'Open the Patient Dashboard' });
  });

  it('the limit table’s step leads to Admin only for an admin', () => {
    const step = content.steps.find((s) => s.key === 'limit-table')!;
    expect(linkFor(step, false)).toBeNull();
    expect(linkFor(step, true)).toMatchObject({ type: 'tab', tab: 'Admin', label: 'Open Admin' });
  });

  it('steps without a link have none for anyone', () => {
    const step = content.steps.find((s) => s.key === 'assessment')!;
    expect(linkFor(step, true)).toBeNull();
  });

  it('the guide is a page of the user docs that exists', () => {
    expect(content.guide.url).toBe('https://docs.firstline.care/clinicians/anesthesia/');
    const page = content.guide.url.replace('https://docs.firstline.care/', '');
    expect(fs.existsSync(path.join(REPO, 'apps', 'docs', 'content', 'docs', page, 'index.mdx'))).toBe(true);
  });
});
