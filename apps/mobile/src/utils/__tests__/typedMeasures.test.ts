// The patient's typed height and weight on Patient Info (Q74).
import { readTypedMeasures } from '@firstline/shared/visits';
import { typedMeasureEntry, typedMeasuresFromRow, typedMeasuresPatch } from '../typedMeasures';

const none = { heightValue: null, heightUnit: null, weightValue: null, weightUnit: null };

describe('typedMeasuresFromRow', () => {
  it('reads REAL or numeric text, and needs a known unit', () => {
    expect(
      typedMeasuresFromRow({ height_value: '176.00', height_unit: 'cm', weight_value: 179.7, weight_unit: '[lb_av]' }),
    ).toEqual({ heightValue: 176, heightUnit: 'cm', weightValue: 179.7, weightUnit: '[lb_av]' });
    expect(typedMeasuresFromRow({ height_value: 70, height_unit: 'yards', weight_value: '', weight_unit: 'kg' })).toEqual(none);
    expect(typedMeasuresFromRow({})).toEqual(none);
  });
});

describe('typedMeasureEntry', () => {
  it("starts from what was entered, else empty in the viewer's units", () => {
    expect(typedMeasureEntry('weight', 81.5, 'kg', 'us')).toEqual({ unit: 'kg', value: '81.5' });
    expect(typedMeasureEntry('height', null, null, 'us')).toEqual({ unit: 'ft_in', value: '', feet: '', inches: '' });
    expect(typedMeasureEntry('weight', null, null, 'metric')).toEqual({ unit: 'kg', value: '' });
  });
});

describe('typedMeasuresPatch', () => {
  const stored = { heightValue: 176, heightUnit: 'cm', weightValue: 81.5, weightUnit: 'kg' };

  it('sends nothing when nothing changed', () => {
    const r = typedMeasuresPatch(stored, {
      height: { unit: 'cm', value: '176' },
      weight: { unit: 'kg', value: '81.5' },
    });
    expect(r).toEqual({ ok: true, patch: {} });
  });

  it('sends a changed pair, feet + inches as total inches, and the server accepts it', () => {
    const r = typedMeasuresPatch(stored, {
      height: { unit: 'ft_in', value: '', feet: '5', inches: '9' },
      weight: { unit: 'kg', value: '81.5' },
    });
    expect(r).toEqual({ ok: true, patch: { heightValue: 69, heightUnit: '[in_i]' } });
    if (r.ok) expect(readTypedMeasures(r.patch)).toEqual({ ok: true, value: r.patch });
  });

  it('clears an emptied field and leaves empty ones alone', () => {
    expect(
      typedMeasuresPatch(stored, { height: { unit: 'cm', value: '176' }, weight: { unit: 'kg', value: '' } }),
    ).toEqual({ ok: true, patch: { weightValue: null, weightUnit: null } });
    expect(
      typedMeasuresPatch(none, { height: { unit: 'cm', value: '' }, weight: { unit: '[lb_av]', value: '' } }),
    ).toEqual({ ok: true, patch: {} });
  });

  it('refuses text and zero with the field named', () => {
    expect(typedMeasuresPatch(none, { height: { unit: 'cm', value: 'abc' }, weight: { unit: 'kg', value: '' } })).toEqual({
      ok: false,
      error: 'Height: enter a number.',
    });
    expect(typedMeasuresPatch(none, { height: { unit: 'cm', value: '' }, weight: { unit: 'kg', value: '0' } })).toEqual({
      ok: false,
      error: 'Weight: enter a number above zero.',
    });
  });

  it('reads 2,5 and ٢٫٥ as 2.5 and refuses 2,500 and 2.5.1, sending nothing', () => {
    expect(typedMeasuresPatch(none, { height: { unit: 'cm', value: '' }, weight: { unit: 'kg', value: '70,5' } })).toEqual({
      ok: true,
      patch: { weightValue: 70.5, weightUnit: 'kg' },
    });
    expect(typedMeasuresPatch(none, { height: { unit: 'cm', value: '١٧٦٫٥' }, weight: { unit: 'kg', value: '' } })).toEqual({
      ok: true,
      patch: { heightValue: 176.5, heightUnit: 'cm' },
    });
    expect(typedMeasuresPatch(none, { height: { unit: 'cm', value: '176' }, weight: { unit: 'kg', value: '2,500' } })).toEqual({
      ok: false,
      error: 'Weight: type a plain number, such as 2.5 or 2500, without thousands separators.',
    });
    expect(typedMeasuresPatch(none, { height: { unit: 'cm', value: '' }, weight: { unit: 'kg', value: '2.5.1' } })).toEqual({
      ok: false,
      // main's reader: 2.5.1 is an unclear number, so the help sentence
      error: 'Weight: type a plain number, such as 2.5 or 2500, without thousands separators.',
    });
  });

  it('English 2.5 and 2 as before', () => {
    expect(typedMeasuresPatch(none, { height: { unit: 'cm', value: '2' }, weight: { unit: 'kg', value: '2.5' } })).toEqual({
      ok: true,
      patch: { heightValue: 2, heightUnit: 'cm', weightValue: 2.5, weightUnit: 'kg' },
    });
  });
});
