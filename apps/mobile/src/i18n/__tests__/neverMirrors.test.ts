// apps/mobile/src/i18n/__tests__/neverMirrors.test.ts
//
// The parts that keep their order on a right-to-left screen. Seen on an iOS simulator in
// Arabic (docs/features/languages/testing.md → first simulator pass): the blood pressure
// fields were drawn diastolic first, a unit stood before its number, a bottom sheet's body
// went empty at full height and the chart's tab strip went empty after a redraw.
import fs from 'fs';
import path from 'path';
import { I18nManager } from 'react-native';
import { inReadingOrder, keepsLtr, runsRightToLeft, scrollsUpright, turnsWithDirection } from '../neverMirrors';

const started = I18nManager.isRTL;
afterEach(() => {
  I18nManager.isRTL = started;
});

function source(file: string): string {
  return fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
}

function count(text: string, piece: string): number {
  return text.split(piece).length - 1;
}

describe('a left-to-right run', () => {
  it('adds no style at all', () => {
    I18nManager.isRTL = false;
    expect(runsRightToLeft()).toBe(false);
    expect(keepsLtr()).toBeUndefined();
    expect(scrollsUpright()).toBeUndefined();
    expect(turnsWithDirection()).toBeUndefined();
    const tabs = ['info', 'visits', 'notes'];
    expect(inReadingOrder(tabs)).toEqual(tabs);
  });
});

describe('a right-to-left run', () => {
  it('keeps a value row left to right', () => {
    I18nManager.isRTL = true;
    expect(runsRightToLeft()).toBe(true);
    expect(keepsLtr()).toEqual({ direction: 'ltr' });
  });

  it('keeps a scroll view left to right and sets its content right to left again', () => {
    I18nManager.isRTL = true;
    expect(scrollsUpright()).toEqual({ outer: { direction: 'ltr' }, inner: { direction: 'rtl' } });
  });

  it('draws a sideways strip from the right, and turns an arrow round', () => {
    I18nManager.isRTL = true;
    expect(inReadingOrder(['info', 'visits', 'notes'])).toEqual(['notes', 'visits', 'info']);
    expect(turnsWithDirection()).toEqual({ transform: [{ scaleX: -1 }] });
  });
});

describe('where it is used', () => {
  it('the vitals form: blood pressure, and every number with its unit', () => {
    const form = source('components/patient-chart/visits/VitalsFormSheet.tsx');
    expect(count(form, '<View style={[styles.inputRow, keepsLtr()]}>')).toBe(2);
    expect(count(form, '<View style={styles.inputRow}>')).toBe(0);
    // Systolic is written first, so it is the left field.
    expect(form.indexOf('testID="vital-systolic"')).toBeLessThan(form.indexOf('testID="vital-diastolic"'));
  });

  it('the measure field: the number before its unit, feet before inches', () => {
    const field = source('components/units/MeasureEntryField.tsx');
    expect(count(field, '<View style={[styles.row, keepsLtr()]}>')).toBe(1);
  });

  it('the anesthesia page: the time header and the graph under it run the same way', () => {
    // The graph is an SVG drawn from the left; the rows around it must not mirror away from it.
    const page = source('components/patient-chart/anesthesia/PageView.tsx');
    expect(count(page, 'backgroundColor: colors.surface }, keepsLtr()]}')).toBe(1);
    expect(count(page, 'style={[styles.scroller, scrollsUpright()?.outer]}')).toBe(1);
    expect(count(page, 'scrollsUpright()?.inner')).toBe(0);
  });

  it('the scroll views of a bottom sheet and the chart tab strip', () => {
    expect(count(source('components/form/FormLayout.tsx'), 'scrollsUpright()')).toBe(1);
    expect(count(source('components/BottomSheet.tsx'), 'scrollsUpright()')).toBe(1);
    // The chart's strip: the scroll view stays left to right, each tab reads right to left.
    const chart = source('components/patient-chart/PatientChartView.tsx');
    expect(count(chart, 'scrollsUpright()?.outer')).toBe(1);
    expect(count(chart, 'scrollsUpright()?.inner')).toBe(1);
    expect(count(chart, 'inReadingOrder(tabs)')).toBe(1);
  });
});
