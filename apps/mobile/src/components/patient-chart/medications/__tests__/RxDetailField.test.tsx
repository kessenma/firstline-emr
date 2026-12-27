import React from 'react';
import { StyleSheet, type TextStyle } from 'react-native';
import { render } from '@testing-library/react-native';
import { RxDetailField, rxLabelColumnWidth, RX_LABEL_COLUMN } from '../RxDetailField';
import { lightColors } from '../../../../utils/colors';
import { fontFamilyTokens } from '@firstline/shared/theme';

const flat = (el: { props: { [key: string]: any } }): TextStyle =>
  StyleSheet.flatten(el.props.style) ?? {};

/** The weight a style draws: the bundled file's weight, else fontWeight (system faces). */
const weightOf = (style: TextStyle): number => {
  for (const files of Object.values(fontFamilyTokens.native)) {
    const hit = Object.entries(files).find(([, name]) => name === style.fontFamily);
    if (hit) return Number(hit[0]);
  }
  return Number(style.fontWeight ?? 400);
};

describe('RxDetailField (audit M3)', () => {
  test('drug name: 14 pt and at least as heavy as its 12 pt label', () => {
    const { getByText } = render(
      <RxDetailField label="Medication" value="Paracetamol" colors={lightColors} fontScale={1} strong />,
    );
    const label = flat(getByText('Medication:'));
    const value = flat(getByText('Paracetamol'));
    expect(value.fontSize).toBeGreaterThanOrEqual(14);
    expect(weightOf(value)).toBeGreaterThanOrEqual(weightOf(label));
    expect(label.fontSize).toBe(12);
    expect(label.color).toBe(lightColors.textSecondary);
  });

  test('dose: tabular figures', () => {
    const { getByText } = render(
      <RxDetailField label="Dosage" value="40 mg" colors={lightColors} fontScale={1} strong tabular />,
    );
    expect(flat(getByText('40 mg')).fontVariant).toEqual(['tabular-nums']);
  });

  test('never cut off: no numberOfLines on label or value', () => {
    const { getByText } = render(
      <RxDetailField label="Diagnosis" value="Fracture of the left distal radius" colors={lightColors} fontScale={1} />,
    );
    expect(getByText('Diagnosis:').props.numberOfLines).toBeUndefined();
    expect(getByText('Fracture of the left distal radius').props.numberOfLines).toBeUndefined();
  });

  test('label column grows with the text size until the pair stacks', () => {
    expect(rxLabelColumnWidth(1)).toBe(RX_LABEL_COLUMN);
    expect(rxLabelColumnWidth(0.82)).toBe(RX_LABEL_COLUMN);
    expect(rxLabelColumnWidth(1.35)).toBe(Math.ceil(RX_LABEL_COLUMN * 1.35));
    const side = render(<RxDetailField label="Diagnosis" value="x" colors={lightColors} fontScale={1.35} />);
    expect(flat(side.getByText('Diagnosis:')).width).toBe(rxLabelColumnWidth(1.35));
    const stacked = render(<RxDetailField label="Diagnosis" value="y" colors={lightColors} fontScale={1.8} />);
    expect(flat(stacked.getByText('Diagnosis:')).width).toBeUndefined();
  });
});
