// The demo label, and "Use a sample" on the chart's add button.

// The add button animates with Reanimated, whose own mock is not built for this jest
// setup. Only what the button uses, with the menu drawn closed.
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (value: number) => ({ value }),
    useAnimatedStyle: (style: () => object) => style(),
    withTiming: (value: number) => value,
    interpolate: (value: number, _input: number[], output: number[]) =>
      output[0] + (output[1] - output[0]) * value,
    Easing: { out: (curve: unknown) => curve, quad: (t: number) => t },
  };
});

jest.mock('../../../services/OrgProfileService', () => ({
  orgProfileStore: { isDemo: jest.fn(() => true) },
}));

import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { ExpandableFAB } from '../../patient-chart/media-gallery/ExpandableFAB';
import { DemoMediaLabel, DemoMediaTile } from '../DemoMediaLabel';

const wrapper = ({ children }: { children: React.ReactNode }) => <ThemeProvider>{children}</ThemeProvider>;
const LABEL = 'Demo: kept on this device, not uploaded';

describe('DemoMediaLabel', () => {
  it('shows the exact wording', () => {
    const { getByText } = render(<DemoMediaLabel />, { wrapper });
    expect(getByText(LABEL)).toBeTruthy();
  });
});

describe('DemoMediaTile', () => {
  it('puts the label on a photo the visitor tried, and opens it on press', () => {
    const onPress = jest.fn();
    const { getByText, UNSAFE_getByType } = render(
      <DemoMediaTile
        item={{ id: 'demo-media-1', uri: 'file:///caches/demo-media/a.jpg', type: 'image', demoLocal: true }}
        onPress={onPress}
      />,
      { wrapper },
    );

    expect(getByText(LABEL)).toBeTruthy();
    fireEvent.press(UNSAFE_getByType(require('react-native').Image));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('adds nothing to a stored photo', () => {
    const { queryByText } = render(
      <DemoMediaTile item={{ id: 'media-1', uri: 'https://files.example.org/a.jpg', type: 'image' }} />,
      { wrapper },
    );
    expect(queryByText(LABEL)).toBeNull();
  });
});

describe('the chart add button', () => {
  const actions = () => ({ onCamera: jest.fn(), onGallery: jest.fn(), onDocument: jest.fn() });

  it('has no "Use a sample" outside the demo', () => {
    const { queryByText, getByText } = render(<ExpandableFAB {...actions()} />, { wrapper });
    expect(getByText('Camera')).toBeTruthy();
    expect(getByText('Gallery')).toBeTruthy();
    expect(getByText('Document')).toBeTruthy();
    expect(queryByText('Use a sample')).toBeNull();
  });

  it('offers "Use a sample" next to the camera in the demo, without opening the camera', () => {
    const handlers = actions();
    const onSample = jest.fn();
    const { getByText } = render(<ExpandableFAB {...handlers} onSample={onSample} />, { wrapper });

    fireEvent.press(getByText('Use a sample'));

    expect(onSample).toHaveBeenCalledTimes(1);
    expect(handlers.onCamera).not.toHaveBeenCalled();
    expect(handlers.onGallery).not.toHaveBeenCalled();
    expect(handlers.onDocument).not.toHaveBeenCalled();
  });
});
