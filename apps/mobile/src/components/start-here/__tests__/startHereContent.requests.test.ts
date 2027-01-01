// Start here's step about the requests for anesthesia: the phone's is the web's, word for word
// (apps/web/components/start-here/startHere.ts), it names the queue by its shared title, and
// what stands under it proposes nothing and says that asking and taking need a connection.
import fs from 'fs';
import path from 'path';
import { REQUESTS_QUEUE_TITLE } from '@firstline/shared/anesthesia';
import { startHereContent } from '../startHereContent';

const REPO = path.join(__dirname, '..', '..', '..', '..', '..', '..');
const STEP = 'Open the Theatre list and find "Asked for, no case yet".';

describe('Start here and the requests for anesthesia', () => {
  const steps = startHereContent('anesthesia').steps;
  const step = steps.find((s) => s.key === 'asked-for-anesthesia');

  it('the phone’s step is the web’s, word for word', () => {
    const web = fs.readFileSync(path.join(REPO, 'apps', 'web', 'components', 'start-here', 'startHere.ts'), 'utf8');
    expect(web).toContain(`text: '${STEP}'`);
    expect(step?.text).toBe(STEP);
    expect(STEP).toContain(REQUESTS_QUEUE_TITLE);
  });

  it('stands after "Start a case." and before the limit table', () => {
    const keys = steps.map((s) => s.key);
    expect(keys.indexOf('asked-for-anesthesia')).toBe(steps.findIndex((s) => s.text === 'Start a case.') + 1);
    expect(keys.indexOf('asked-for-anesthesia')).toBe(keys.indexOf('limit-table') - 1);
  });

  it('says where it is and that a connection is needed, and opens nothing by itself', () => {
    expect(step?.where).toContain('My cases, then Theatre list');
    expect(step?.where).toContain('Ask for anesthesia');
    expect(step?.where).toContain('need a connection');
    expect(step?.link).toBeUndefined();
  });
});
