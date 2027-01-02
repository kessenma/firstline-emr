// AI model downloads > Voice Dictation > Test (and Voice commands) open their screens
// (ModelDownloadsSheet.tsx).
// Held here:
// - Test closes the downloads sheet first; the screen opens only once the sheet has gone
//   (BottomSheet's onDismissed), never while it is still on screen;
// - a close that never reports back still opens the screen after a short wait, once;
// - a plain close (swipe, X) opens nothing;
// - without a way to open screens the Test button does nothing.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ModelDownloadsSheet } from '../ModelDownloadsSheet';

const mockSheet: { onDismissed?: () => void } = {};
jest.mock('../../../../components/BottomSheet', () => {
  const { View: V } = require('react-native');
  return {
    BottomSheet: ({ visible, children, onDismissed }: { visible: boolean; children: React.ReactNode; onDismissed?: () => void }) => {
      mockSheet.onDismissed = onDismissed;
      return visible ? <V>{children}</V> : null;
    },
  };
});
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
}));
jest.mock('../TranslationModelSection', () => ({ TranslationModelSection: () => null }));
jest.mock('../VoiceDictationSection', () => {
  const { TouchableOpacity: T, Text: X } = require('react-native');
  return {
    VoiceDictationSection: ({ onTryDictation, onVoiceCommands }: { onTryDictation?: () => void; onVoiceCommands?: () => void }) => (
      <>
        <T testID="try" onPress={onTryDictation} disabled={!onTryDictation}>
          <X>Test</X>
        </T>
        <T testID="commands" onPress={onVoiceCommands} disabled={!onVoiceCommands}>
          <X>Voice commands</X>
        </T>
      </>
    ),
  };
});

beforeEach(() => {
  jest.useFakeTimers();
  mockSheet.onDismissed = undefined;
});
afterEach(() => {
  jest.useRealTimers();
});

function setup(withScreens = true) {
  const onClose = jest.fn();
  const onOpenScreen = jest.fn();
  const view = render(
    <ModelDownloadsSheet visible onClose={onClose} onOpenScreen={withScreens ? onOpenScreen : undefined} />,
  );
  fireEvent.press(view.getByText('Voice Dictation'));
  return { ...view, onClose, onOpenScreen };
}

describe('ModelDownloadsSheet: the try screen', () => {
  it('closes the sheet first and opens the screen once the sheet has gone', () => {
    const { getByTestId, onClose, onOpenScreen } = setup();
    fireEvent.press(getByTestId('try'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenScreen).not.toHaveBeenCalled();

    act(() => mockSheet.onDismissed?.());
    expect(onOpenScreen).toHaveBeenCalledWith('TryDictation');

    // The fallback wait does not open it a second time.
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(onOpenScreen).toHaveBeenCalledTimes(1);
  });

  it('opens the screen after a short wait when the close never reports back', () => {
    const { getByTestId, onOpenScreen } = setup();
    fireEvent.press(getByTestId('try'));
    act(() => {
      jest.advanceTimersByTime(1499);
    });
    expect(onOpenScreen).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(onOpenScreen).toHaveBeenCalledTimes(1);
    // A late dismiss afterwards opens nothing more.
    act(() => mockSheet.onDismissed?.());
    expect(onOpenScreen).toHaveBeenCalledTimes(1);
  });

  it('a second tap while the sheet closes asks only once', () => {
    const { getByTestId, onClose, onOpenScreen } = setup();
    fireEvent.press(getByTestId('try'));
    fireEvent.press(getByTestId('try'));
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => mockSheet.onDismissed?.());
    expect(onOpenScreen).toHaveBeenCalledTimes(1);
  });

  it('Voice commands opens its screen the same way', () => {
    const { getByTestId, onClose, onOpenScreen } = setup();
    fireEvent.press(getByTestId('commands'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenScreen).not.toHaveBeenCalled();
    act(() => mockSheet.onDismissed?.());
    expect(onOpenScreen).toHaveBeenCalledWith('VoiceCommands');
  });

  it('a plain close opens nothing', () => {
    const { onOpenScreen } = setup();
    act(() => mockSheet.onDismissed?.());
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(onOpenScreen).not.toHaveBeenCalled();
  });

  it('without a way to open screens, Test does nothing', () => {
    const { getByTestId, onClose } = setup(false);
    fireEvent.press(getByTestId('try'));
    expect(onClose).not.toHaveBeenCalled();
  });
});
