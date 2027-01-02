// Start here's three steps of the anesthesia record's second round: the short case; drips, After
// the case and paper pages; a mission's settings page. Each names the thing by the words its
// screen uses and says where it is. None opens anything, names a number or reads as advice.
import { SETTINGS_PAGE_TITLE } from '@firstline/shared/anesthesia';
import { ADD_PAPER_PAGE, PAPER_PAGES_TITLE } from '../../../utils/anesthesia/paperPages';
import { SHORT_CASE_TITLE } from '../../../utils/anesthesia/shortCase';
import { linkFor, startHereContent } from '../startHereContent';

const steps = startHereContent('anesthesia').steps;
const keys = steps.map((s) => s.key);
const stepOf = (key: string) => steps.find((s) => s.key === key)!;

describe('Start here and the record’s second round', () => {
  it('the three steps stand after the limit table and before the emergency manual, which stays last', () => {
    expect(keys.slice(keys.indexOf('limit-table') + 1)).toEqual([
      'short-case',
      'drips-after-paper',
      'mission-settings',
      'emergency-manual',
    ]);
  });

  it('the short case is named as its button names it, and the step says where the button is', () => {
    const step = stepOf('short-case');
    expect(step.text).toBe('Chart a short case.');
    expect(step.where).toContain(`${SHORT_CASE_TITLE} is on the Anesthesia record bar`);
    expect(step.where).toContain('outside an operation');
  });

  it('drips, After the case and paper pages are named as their screens name them', () => {
    const step = stepOf('drips-after-paper');
    expect(step.where).toContain('Drip instead');
    expect(step.where).toContain('After the case is on the After tab');
    expect(step.where).toContain(`${PAPER_PAGES_TITLE} is on Summary`);
    // The step's own words for the paper page follow the button's: a photo of a paper record.
    expect(ADD_PAPER_PAGE).toBe('Add a photo of the paper record');
    expect(step.text).toContain('a photo of a paper record');
  });

  it('the settings page is named by its title, and the step says a change takes a connection', () => {
    const step = stepOf('mission-settings');
    expect(step.text).toBe(`Find a mission's ${SETTINGS_PAGE_TITLE}.`);
    expect(step.where).toContain(`${SETTINGS_PAGE_TITLE} is near the top of the Theatre list`);
    expect(step.where).toContain('To change a setting you need a connection.');
  });

  it('none of the three opens anything, for an admin or anyone else', () => {
    for (const key of ['short-case', 'drips-after-paper', 'mission-settings']) {
      expect(stepOf(key).link).toBeUndefined();
      expect(linkFor(stepOf(key), true)).toBeNull();
      expect(linkFor(stepOf(key), false)).toBeNull();
    }
  });

  it('none says who a person is: no kind of account and no mark is named', () => {
    const words = ['short-case', 'drips-after-paper', 'mission-settings'].map((key) => `${stepOf(key).text} ${stepOf(key).where}`).join(' ');
    expect(words).not.toMatch(/account type|user type|licen[sc]ed|verified|certified|qualified/i);
    expect(words).not.toMatch(/\d/);
  });
});
