// MedGemma's specialty suggestion on the phone (docs/features/medgemma/triage-specialty.md, How it
// shows): what a card and the specialty sheet show for each server state and patient, and how the
// server's answers are read. The rule is the web's TriageSuggestionView; the card leaves out the
// lines nobody can act on.
import { MEDGEMMA_OFF, type MedGemmaServerInfo, type TriageSpecialtySuggestionView } from '@firstline/shared/medgemma';
import {
  batchClock,
  idChunks,
  readSuggestion,
  readSuggestions,
  suggestionShows,
  suggestionsWanted,
  type SuggestionInput,
} from '../medgemma/triageSuggestion';
import { readMedGemmaInfo } from '../../hooks/useMedGemma';

jest.mock('../../hooks/useServerInfo', () => ({ useServerInfo: () => ({ serverInfo: null }) }));

const ON: MedGemmaServerInfo = { available: true, hidden: false, features: ['triage_specialty', 'look_first'], suggestNow: true, nextRunAt: '2026-12-31T14:00:00Z' };
const P = '00000000-0000-4000-8000-00000000a001';
const SUGGESTED: TriageSpecialtySuggestionView = {
  patientId: P,
  state: 'suggested',
  id: 's1',
  suggestions: ['Internal Medicine', 'Cardiology'],
  reason: 'chest pain over 50',
  unsure: false,
  madeAt: '2026-12-31T13:00:00Z',
};

const input = (over: Partial<SuggestionInput> = {}): SuggestionInput => ({
  info: ON,
  view: SUGGESTED,
  editable: true,
  hasSpecialty: false,
  hasClinician: () => true,
  place: 'card',
  ...over,
});

describe('what shows', () => {
  it('a suggestion: the names, the reason on the first only, "no clinician yet" where none holds it', () => {
    expect(suggestionShows(input({ hasClinician: (n) => n !== 'Cardiology' }))).toEqual({
      kind: 'suggested',
      unsure: false,
      names: [
        { name: 'Internal Medicine', reason: 'chest pain over 50', noClinician: false },
        { name: 'Cardiology', reason: null, noClinician: true },
      ],
    });
    expect(suggestionShows(input({ view: { ...SUGGESTED, unsure: true } }))).toMatchObject({ kind: 'suggested', unsure: true });
  });

  it('needs a person, on the card and in the sheet', () => {
    for (const why of ['too_thin', 'not_sure'] as const) {
      const view: TriageSpecialtySuggestionView = { patientId: P, state: 'needs_person', id: 'n', why, madeAt: '' };
      for (const place of ['card', 'sheet'] as const) expect(suggestionShows(input({ view, place }))).toEqual({ kind: 'needsPerson', why });
    }
  });

  it('nothing yet: the next batch and Suggest now in the sheet, nothing on the card', () => {
    const view: TriageSpecialtySuggestionView = { patientId: P, state: 'none' };
    expect(suggestionShows(input({ view, place: 'card' }))).toEqual({ kind: 'nothing' });
    expect(suggestionShows(input({ view, place: 'sheet' }))).toEqual({ kind: 'waiting', nextRunAt: ON.nextRunAt, suggestNow: true });
    expect(suggestionShows(input({ view, place: 'sheet', info: { ...ON, suggestNow: false, nextRunAt: null } }))).toEqual({
      kind: 'waiting',
      nextRunAt: null,
      suggestNow: false,
    });
  });

  it('no model connected: the greyed line in the sheet, nothing on the card; hidden or off: nothing', () => {
    expect(suggestionShows(input({ info: MEDGEMMA_OFF, place: 'sheet' }))).toEqual({ kind: 'greyed' });
    expect(suggestionShows(input({ info: null, place: 'sheet' }))).toEqual({ kind: 'greyed' });
    expect(suggestionShows(input({ info: MEDGEMMA_OFF, place: 'card' }))).toEqual({ kind: 'nothing' });
    expect(suggestionShows(input({ info: { ...ON, hidden: true }, place: 'sheet' }))).toEqual({ kind: 'nothing' });
    expect(suggestionShows(input({ info: { ...MEDGEMMA_OFF, hidden: true }, place: 'sheet' }))).toEqual({ kind: 'nothing' });
    expect(suggestionShows(input({ info: { ...ON, features: ['look_first'] }, place: 'sheet' }))).toEqual({ kind: 'nothing' });
  });

  it('nothing until the specialty can be picked, and nothing once it has one', () => {
    for (const place of ['card', 'sheet'] as const) {
      expect(suggestionShows(input({ editable: false, place }))).toEqual({ kind: 'nothing' });
      expect(suggestionShows(input({ hasSpecialty: true, place }))).toEqual({ kind: 'nothing' });
      expect(suggestionShows(input({ editable: false, info: MEDGEMMA_OFF, place }))).toEqual({ kind: 'nothing' });
    }
    expect(suggestionShows(input({ view: undefined }))).toEqual({ kind: 'nothing' });
  });

  it('the phone asks the server only while the request is on', () => {
    expect(suggestionsWanted(ON)).toBe(true);
    expect(suggestionsWanted(MEDGEMMA_OFF)).toBe(false);
    expect(suggestionsWanted({ ...ON, hidden: true })).toBe(false);
    expect(suggestionsWanted({ ...ON, features: [] })).toBe(false);
    expect(suggestionsWanted(undefined)).toBe(false);
  });
});

describe('the server\'s answers', () => {
  it('one view per id asked; ids the server left out read as nothing yet; odd rows are dropped', () => {
    const other = '00000000-0000-4000-8000-00000000a002';
    const third = '00000000-0000-4000-8000-00000000a003';
    const body = {
      suggestions: [
        SUGGESTED,
        { patientId: other, state: 'needs_person', id: 'n', why: 'too_thin', madeAt: '' },
        { patientId: third, state: 'suggested', suggestions: 'Cardiology', unsure: false },
        null,
      ],
    };
    const views = readSuggestions(body, [P, other, third]);
    expect(views.get(P)).toEqual(SUGGESTED);
    expect(views.get(other)).toMatchObject({ state: 'needs_person', why: 'too_thin' });
    expect(views.get(third)).toEqual({ patientId: third, state: 'none' });
    expect([...readSuggestions(null, [P]).values()]).toEqual([{ patientId: P, state: 'none' }]);
    expect(readSuggestion(SUGGESTED, P)).toEqual(SUGGESTED);
    expect(readSuggestion(SUGGESTED, 'another')).toEqual({ patientId: 'another', state: 'none' });
    expect(readSuggestion(undefined, P)).toEqual({ patientId: P, state: 'none' });
  });

  it('asks at most 100 patients a request, each once', () => {
    const ids = Array.from({ length: 230 }, (_, i) => `id-${i}`);
    const chunks = idChunks([...ids, 'id-1']);
    expect(chunks.map((c) => c.length)).toEqual([100, 100, 30]);
    expect(chunks.flat()).toEqual(ids);
  });

  it('the next batch reads as a clock time; anything else as nothing', () => {
    expect(batchClock('2026-12-31T14:05:00')).toBe('14:05');
    expect(batchClock('soon')).toBeNull();
  });

  it('server info: the medgemma block read with care, nothing connected without one', () => {
    expect(readMedGemmaInfo(ON)).toEqual(ON);
    expect(readMedGemmaInfo(undefined)).toEqual(MEDGEMMA_OFF);
    expect(readMedGemmaInfo({ available: 'yes', features: ['triage_specialty', 'explain'], nextRunAt: 7 })).toEqual({
      ...MEDGEMMA_OFF,
      features: ['triage_specialty'],
    });
  });
});
