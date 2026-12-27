// The chart header frame and its compact row (design-system Phase 4b): Reduce Motion switches
// without animating, only the form on show is reachable by touch and screen readers, and the
// compact row reads the name, age/sex and the allergy state.
import React from 'react';
import { Text as RNText } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import type { ListItemRow } from '@firstline/shared/clinical';
import { CollapsingChartHeader } from '../CollapsingChartHeader';
import { ChartAllergyBand, ChartCompactRow } from '../ChartHeaderParts';
import { ageSexFacts, chartAllergies } from '../../../../utils/chartHeaderFacts';

// react-native-reanimated/mock can't load under this jest config: the few pieces used here.
jest.mock('react-native-reanimated', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (v: number) => ReactMock.useRef({ value: v }).current,
    useAnimatedStyle: (fn: () => object) => fn(),
    withTiming: jest.fn((v: number) => v),
    Easing: { out: () => () => 0, cubic: () => 0 },
  };
});
const { withTiming } = jest.requireMock('react-native-reanimated') as { withTiming: jest.Mock };

const wrap = (ui: React.ReactElement) => <ThemeProvider>{ui}</ThemeProvider>;

function frame(state: 'expanded' | 'collapsed', reduceMotion: boolean) {
  return wrap(
    <CollapsingChartHeader
      state={state}
      reduceMotion={reduceMotion}
      expanded={<RNText>Open header</RNText>}
      compact={<RNText>Compact row</RNText>}
    />,
  );
}

const hidden = { includeHiddenElements: true };

describe('CollapsingChartHeader', () => {
  beforeEach(() => withTiming.mockClear());

  it('animates the switch with motion allowed', () => {
    const view = render(frame('expanded', false));
    withTiming.mockClear();
    view.rerender(frame('collapsed', false));
    expect(withTiming).toHaveBeenCalledWith(1, expect.anything());
  });

  it('switches without animation under Reduce Motion, and the state still changes', () => {
    const view = render(frame('expanded', true));
    view.rerender(frame('collapsed', true));
    expect(withTiming).not.toHaveBeenCalled();
    expect(view.getByTestId('chart-header-compact', hidden).props.accessibilityElementsHidden).toBe(false);
    expect(view.getByTestId('chart-header-open', hidden).props.accessibilityElementsHidden).toBe(true);
  });

  it('only the form on show takes touches and is read out', () => {
    const open = render(frame('expanded', false));
    expect(open.getByTestId('chart-header-open', hidden).props.pointerEvents).toBe('auto');
    expect(open.getByTestId('chart-header-compact', hidden).props.pointerEvents).toBe('none');
    expect(open.getByTestId('chart-header-compact', hidden).props.importantForAccessibility).toBe(
      'no-hide-descendants',
    );
    // Screen-reader queries skip the hidden form: the compact row is not found twice.
    expect(open.queryByText('Compact row')).toBeNull();
    expect(open.getByText('Open header')).toBeTruthy();

    const closed = render(frame('collapsed', false));
    expect(closed.getByTestId('chart-header-open', hidden).props.pointerEvents).toBe('none');
    expect(closed.queryByText('Open header')).toBeNull();
    expect(closed.getByText('Compact row')).toBeTruthy();
  });

  it('reports what closing gains once both forms are measured', () => {
    const onGain = jest.fn();
    const view = render(
      wrap(
        <CollapsingChartHeader
          state="expanded"
          reduceMotion={false}
          expanded={<RNText>Open</RNText>}
          compact={<RNText>Row</RNText>}
          onGainChange={onGain}
        />,
      ),
    );
    const layout = (h: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 400, height: h } } });
    fireEvent(view.getByTestId('chart-header-open', hidden), 'layout', layout(210));
    fireEvent(view.getByTestId('chart-header-compact', hidden), 'layout', layout(53));
    expect(onGain).toHaveBeenLastCalledWith(157);
  });
});

const TODAY = new Date(2026, 11, 27);
const latex = { id: 'a1', patientId: 'p', kind: 'allergy', text: 'Latex', status: 'active', severity: 'severe' } as ListItemRow;
const nka = {
  id: 'a2', patientId: 'p', kind: 'allergy', text: 'No known allergies', status: 'active',
  code: 'no-known-allergies', codeSystem: require('@firstline/shared/clinical').NO_KNOWN_ALLERGIES.codeSystem,
} as ListItemRow;

describe('ChartCompactRow', () => {
  it('shows name, age/sex and an allergy marker that opens the header', () => {
    const onExpand = jest.fn();
    const view = render(
      wrap(
        <ChartCompactRow
          name="Mahmoud Qasem"
          ageSex={ageSexFacts(new Date(1980, 0, 1), 'Male', TODAY)}
          allergies={chartAllergies([latex], false, null)}
          onBack={jest.fn()}
          onExpand={onExpand}
        />,
      ),
    );
    expect(view.getByText('Mahmoud Qasem').props.numberOfLines).toBe(1);
    expect(view.getByText('46 y · M')).toBeTruthy();
    expect(view.getByLabelText('Mahmoud Qasem, 46 years, Male')).toBeTruthy();
    const marker = view.getByLabelText('Allergies: Latex (severe)');
    expect(view.getByText('1 allergy')).toBeTruthy();
    fireEvent.press(marker);
    expect(onExpand).toHaveBeenCalledTimes(1);
  });

  it('without allergies there is no marker, and the row still reads the answer', () => {
    const view = render(
      wrap(
        <ChartCompactRow
          name="Huda Yasin"
          ageSex={null}
          allergies={chartAllergies([nka], false, null)}
          onBack={jest.fn()}
          onExpand={jest.fn()}
        />,
      ),
    );
    expect(view.queryByTestId('chart-header-allergy-marker')).toBeNull();
    expect(view.getByLabelText('Huda Yasin, No known allergies')).toBeTruthy();
  });

  it('an unreadable list is marked', () => {
    const view = render(
      wrap(
        <ChartCompactRow
          name="Huda Yasin"
          ageSex={null}
          allergies={chartAllergies([], false, 'read failed')}
          onBack={jest.fn()}
          onExpand={jest.fn()}
        />,
      ),
    );
    expect(view.getByText('Allergies?')).toBeTruthy();
  });
});

describe('ChartAllergyBand', () => {
  it('prints the whole allergy line without a line limit', () => {
    const view = render(wrap(<ChartAllergyBand allergies={chartAllergies([latex], false, null)} />));
    const line = view.getByText('Allergies: Latex (severe)');
    expect(line.props.numberOfLines).toBeUndefined();
  });

  it('prints nothing while the list is loading', () => {
    const view = render(wrap(<ChartAllergyBand allergies={chartAllergies([], true, null)} />));
    expect(view.queryByTestId('chart-allergies')).toBeNull();
  });
});

// Allergy text is small (13-14 pt): it must reach 4.5:1 on the header ground in both themes.
function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('allergy colour', () => {
  const { lightColors, darkColors } = require('../../../../utils/colors');

  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ])('errorText on the header surface reaches 4.5:1 (%s)', (_name, colors) => {
    expect(contrast(colors.errorText, colors.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('the marker and the line are drawn in errorText', () => {
    const marker = render(
      wrap(
        <ChartCompactRow
          name="M.Q."
          ageSex={null}
          allergies={chartAllergies([latex], false, null)}
          onBack={jest.fn()}
          onExpand={jest.fn()}
        />,
      ),
    );
    const flat = (el: any) => Object.assign({}, ...[el.props.style].flat(Infinity).filter(Boolean));
    expect(flat(marker.getByText('1 allergy')).color).toBe(lightColors.errorText);
    const band = render(wrap(<ChartAllergyBand allergies={chartAllergies([latex], false, null)} />));
    expect(flat(band.getByText('Allergies: Latex (severe)')).color).toBe(lightColors.errorText);
  });
});
