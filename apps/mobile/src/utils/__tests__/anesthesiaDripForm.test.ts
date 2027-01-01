// The drip forms and the "where did the patient go" form, as they are held and read
// (utils/anesthesia/dripForm.ts, handoffForm.ts).
//
// Every drug and person is made up and every rate is a test value.
import { builtInDestinations, infusionsOf, type CaseInfusionStep, type Infusion } from '@firstline/shared/anesthesia';
import { at, infusionStep } from '@firstline/shared/anesthesia/testing';
import {
  dripIdentity,
  dripRateDraftFor,
  emptyDripStart,
  emptyDripStop,
  readDripRate,
  readDripStart,
  readDripStop,
  stopTotalSource,
  takeFigure,
} from '../anesthesia/dripForm';
import { dripFigure } from '../anesthesia/drips';
import { emptyHandoffDraft, handoffDraftTouched, readHandoffDraft } from '../anesthesia/handoffForm';

const one = (steps: CaseInfusionStep[]): Infusion => infusionsOf(steps)[0]!;
const running = (rate = 12, rateUnit = 'ml/h', over: Partial<CaseInfusionStep> = {}) =>
  one([infusionStep('start', 'Test drug', '14:00', { id: 'd1', rate, rateUnit, drugKey: 'test_drug', strength: '1 mg/mL', route: 'IV', ...over })]);

describe('starting a drip', () => {
  test('the form starts with nothing in it: no drug, no rate, no unit, no route', () => {
    expect(emptyDripStart()).toEqual({ drugKey: null, drug: '', strength: '', route: '', rate: '', rateUnit: '' });
  });

  test('it is read as typed: the number, its unit, the strength', () => {
    const read = readDripStart({ drugKey: null, drug: ' Test drug ', strength: ' 1 mg/mL ', route: 'IV', rate: '0.0125', rateUnit: 'mg/h' }, null);
    expect(read).toEqual({
      ok: true,
      value: { step: 'start', drug: 'Test drug', drugKey: null, strength: '1 mg/mL', route: 'IV', rate: 0.0125, rateUnit: 'mg/h' },
    });
  });

  test('a list drug keeps its key and its list name; a typed unit is kept as typed', () => {
    const read = readDripStart({ drugKey: 'test_drug', drug: '', strength: '', route: '', rate: '7', rateUnit: ' drops/min ' }, 'Test drug');
    expect(read).toEqual({
      ok: true,
      value: { step: 'start', drug: 'Test drug', drugKey: 'test_drug', strength: null, route: null, rate: 7, rateUnit: 'drops/min' },
    });
  });

  test('what stops it: no drug, no rate, a rate of 0, no unit, a number that is not clear', () => {
    const filled = { drugKey: null, drug: 'Test drug', strength: '', route: '', rate: '7', rateUnit: 'ml/h' };
    expect(readDripStart({ ...filled, drug: ' ' }, null)).toEqual({ ok: false, error: 'Choose the drug, or type one.' });
    expect(readDripStart({ ...filled, rate: '' }, null)).toEqual({ ok: false, error: 'Type the rate.' });
    expect(readDripStart({ ...filled, rate: '0' }, null)).toEqual({ ok: false, error: 'The rate must be above 0. To end a drip, stop it.' });
    expect(readDripStart({ ...filled, rateUnit: ' ' }, null)).toEqual({ ok: false, error: "Choose the rate's unit, or type one." });
    expect(readDripStart({ ...filled, rateUnit: 'x'.repeat(33) }, null)).toEqual({ ok: false, error: 'The unit can be at most 32 characters.' });
    expect(readDripStart({ ...filled, rate: '1.000' }, null).ok).toBe(false);
  });
});

describe('a change of rate', () => {
  test('the number starts empty; the unit is the one the drip is in now', () => {
    expect(dripRateDraftFor(running(12, 'ml/h'))).toEqual({ rate: '', rateUnit: 'ml/h' });
    const changed = one([
      infusionStep('start', 'Test drug', '14:00', { id: 'd1', rate: 12, rateUnit: 'ml/h' }),
      infusionStep('rate', 'Test drug', '14:20', { infusionId: 'd1', rate: 3, rateUnit: 'mcg/kg/min' }),
    ]);
    expect(dripRateDraftFor(changed)).toEqual({ rate: '', rateUnit: 'mcg/kg/min' });
  });

  test('it repeats the drip: its id, drug, key, strength and route', () => {
    const drip = running();
    expect(dripIdentity(drip)).toEqual({ infusionId: 'd1', drug: 'Test drug', drugKey: 'test_drug', strength: '1 mg/mL', route: 'IV' });
    expect(readDripRate(drip, { rate: '6', rateUnit: 'ml/h' })).toEqual({
      ok: true,
      value: { step: 'rate', infusionId: 'd1', drug: 'Test drug', drugKey: 'test_drug', strength: '1 mg/mL', route: 'IV', rate: 6, rateUnit: 'ml/h' },
    });
    expect(readDripRate(drip, { rate: '', rateUnit: 'ml/h' })).toEqual({ ok: false, error: 'Type the rate.' });
    expect(readDripRate(drip, { rate: '0', rateUnit: 'ml/h' }).ok).toBe(false);
  });
});

describe('stopping a drip', () => {
  test('the total and its unit start empty', () => {
    expect(emptyDripStop()).toEqual({ total: '', totalUnit: '', taken: null });
  });

  test('a stop with no total is saved with none: nothing is filled in for the person', () => {
    expect(readDripStop(running(), emptyDripStop())).toEqual({
      ok: true,
      value: { step: 'stop', infusionId: 'd1', drug: 'Test drug', drugKey: 'test_drug', strength: '1 mg/mL', route: 'IV', total: null },
    });
    // A unit chosen with no number is not a total.
    expect(readDripStop(running(), { total: ' ', totalUnit: 'ml', taken: null })).toMatchObject({ ok: true, value: { total: null } });
  });

  test('a typed total is saved as typed, in its unit as typed, and says typed', () => {
    expect(readDripStop(running(), { total: '11.5', totalUnit: 'ml', taken: null })).toMatchObject({
      ok: true,
      value: { total: { amount: 11.5, unit: 'ml', source: 'typed' } },
    });
    // Another unit than the rate's amount is kept; nothing is compared or converted.
    expect(readDripStop(running(12, 'ml/h'), { total: '40', totalUnit: 'mg', taken: null })).toMatchObject({
      ok: true,
      value: { total: { amount: 40, unit: 'mg', source: 'typed' } },
    });
    expect(readDripStop(running(), { total: '0', totalUnit: 'ml', taken: null })).toMatchObject({ ok: true, value: { total: { amount: 0 } } });
  });

  test('a total needs a unit and a clear number', () => {
    expect(readDripStop(running(), { total: '5', totalUnit: '', taken: null })).toEqual({ ok: false, error: "Choose the total's unit, or type one." });
    expect(readDripStop(running(), { total: '1.000', totalUnit: 'ml', taken: null }).ok).toBe(false);
  });

  test('one tap takes the figure: the number, its unit and the moment; the entry then says taken', () => {
    const drip = running(12, 'ml/h');
    const figure = dripFigure(drip, at('14:30'));
    const taken = takeFigure(figure, at('14:30'))!;
    expect(taken).toEqual({ total: '6', totalUnit: 'ml', taken: { amount: 6, unit: 'ml', atMs: at('14:30') } });
    expect(stopTotalSource(taken)).toBe('taken');
    expect(readDripStop(drip, taken)).toMatchObject({ ok: true, value: { total: { amount: 6, unit: 'ml', source: 'taken' } } });
  });

  test('a figure with decimals is taken and saved (seen on a simulator: 1.854 was refused as unclear)', () => {
    // By hand: 12 × 123 s + 6 × 124 s + 9 × 495 s, over 3600 = 0.41 + 0.2067 + 1.2375 = 1.8542 ml.
    const drip = one([
      infusionStep('start', 'Test drug', '14:00:00', { id: 'd1', rate: 12, rateUnit: 'ml/h' }),
      infusionStep('rate', 'Test drug', '14:02:03', { infusionId: 'd1', rate: 6, rateUnit: 'ml/h' }),
      infusionStep('rate', 'Test drug', '14:04:07', { infusionId: 'd1', rate: 9, rateUnit: 'ml/h' }),
    ]);
    const figure = dripFigure(drip, at('14:12:22'));
    expect(figure).toMatchObject({ kind: 'figure', amount: 1.85, text: '1.85 ml', working: '12 ml/h × 2 min 3 s + 6 ml/h × 2 min 4 s + 9 ml/h × 8 min 15 s' });
    const taken = takeFigure(figure, at('14:12:22'))!;
    expect(taken.total).toBe('1.85');
    expect(readDripStop(drip, taken)).toMatchObject({ ok: true, value: { total: { amount: 1.85, unit: 'ml', source: 'taken' } } });
  });

  test('a taken number is never read back as typed text; the same digits typed by a person still are', () => {
    const drip = running(12, 'ml/h');
    const shown = { total: '1.854', totalUnit: 'ml', taken: { amount: 1.854, unit: 'ml', atMs: at('14:30') } };
    expect(readDripStop(drip, shown)).toMatchObject({ ok: true, value: { total: { amount: 1.854, unit: 'ml', source: 'taken' } } });
    const typed = readDripStop(drip, { ...shown, taken: null });
    expect(typed.ok).toBe(false);
  });

  test('anything typed or changed after the tap makes it a typed total', () => {
    const taken = takeFigure(dripFigure(running(12, 'ml/h'), at('14:30')), at('14:30'))!;
    expect(stopTotalSource({ ...taken, total: '6.5' })).toBe('typed');
    expect(stopTotalSource({ ...taken, totalUnit: 'mg' })).toBe('typed');
    expect(stopTotalSource({ ...taken, taken: null })).toBe('typed');
    expect(readDripStop(running(12, 'ml/h'), { ...taken, total: '7' })).toMatchObject({ value: { total: { amount: 7, source: 'typed' } } });
  });

  test('there is nothing to take when no figure exists', () => {
    expect(takeFigure(null, at('14:30'))).toBeNull();
    expect(takeFigure(dripFigure(running(3, 'mcg/kg/min'), at('14:30')), at('14:30'))).toBeNull();
  });
});

describe('where the patient went', () => {
  const places = builtInDestinations();

  test('the form starts with nothing chosen', () => {
    expect(emptyHandoffDraft()).toEqual({ wentTo: null, note: '', receiver: null, role: '' });
    expect(handoffDraftTouched(emptyHandoffDraft())).toBe(false);
    expect(handoffDraftTouched({ ...emptyHandoffDraft(), wentTo: 'ward' })).toBe(true);
  });

  test('a place is needed; who took over is not', () => {
    expect(readHandoffDraft(emptyHandoffDraft(), places)).toEqual({ ok: false, errors: ['Say where the patient went.'] });
    expect(readHandoffDraft({ ...emptyHandoffDraft(), wentTo: 'home' }, places)).toEqual({
      ok: true,
      value: { wentTo: 'home', wentToLabel: 'Home', wentToNote: null, receiverUserId: null, receiverName: null, receiverRole: null },
    });
  });

  test('the place keeps the label it was shown with; a person from the directory keeps their account, a typed name has none', () => {
    const own = [{ key: 'tent_b', label: 'Tent B' }];
    expect(
      readHandoffDraft({ wentTo: 'tent_b', note: ' bed 3 ', receiver: { userId: 'user-9', name: ' Nurse Made-up ' }, role: ' recovery nurse ' }, own),
    ).toEqual({
      ok: true,
      value: { wentTo: 'tent_b', wentToLabel: 'Tent B', wentToNote: 'bed 3', receiverUserId: 'user-9', receiverName: 'Nurse Made-up', receiverRole: 'recovery nurse' },
    });
    expect(readHandoffDraft({ wentTo: 'ward', note: '', receiver: { userId: null, name: 'Someone Typed' }, role: '' }, places)).toMatchObject({
      ok: true,
      value: { receiverUserId: null, receiverName: 'Someone Typed', receiverRole: null },
    });
  });

  test('a place that is not on the list in force is not saved', () => {
    expect(readHandoffDraft({ ...emptyHandoffDraft(), wentTo: 'ward' }, [{ key: 'tent_b', label: 'Tent B' }]).ok).toBe(false);
  });

  test('a role with no name, and text that is too long, are said', () => {
    expect(readHandoffDraft({ wentTo: 'ward', note: '', receiver: null, role: 'nurse' }, places)).toEqual({
      ok: false,
      errors: ['Say who took over, or clear the role.'],
    });
    expect(readHandoffDraft({ wentTo: 'ward', note: 'x'.repeat(501), receiver: null, role: '' }, places)).toEqual({
      ok: false,
      errors: ['The note can be at most 500 characters.'],
    });
  });
});
