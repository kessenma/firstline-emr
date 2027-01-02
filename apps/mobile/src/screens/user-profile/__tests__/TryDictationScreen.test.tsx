// The settings try screen (TryDictationScreen.tsx): the dictation panel on a stack screen.
// Held here:
// - the screen shows the panel, and a finished try shows what was dictated in an alert, as the
//   old sheet did; Save draft in the try shows it too (nothing is saved);
// - after a finished try the panel starts again (a new panel), and the screen stays open;
// - the tab bar is hidden while the screen is in front and comes back when it leaves;
// - the alert text lists only the dictated fields, or says nothing was captured.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import TryDictationScreen, { dictationTryText } from '../TryDictationScreen';

const mockTabBar = { hideTabBar: jest.fn(), showTabBar: jest.fn() };
jest.mock('../../../contexts/TabBarVisibilityContext', () => ({ useTabBarVisibility: () => mockTabBar }));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('react-native-safe-area-context', () => {
  const { View: V } = require('react-native');
  return {
    SafeAreaView: V,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
let mockBlur: (() => void) | undefined;
jest.mock('@react-navigation/native', () => {
  const R = require('react');
  return {
    useFocusEffect: (effect: () => (() => void) | undefined) => {
      R.useEffect(() => {
        const cleanup = effect();
        mockBlur = cleanup ?? undefined;
        return cleanup;
      }, [effect]);
    },
  };
});
let mockPanelMounts = 0;
jest.mock('../../../components/patient-chart/notes/voice-dictation/VoiceDictationPanel', () => {
  const R = require('react');
  const { Text: X, TouchableOpacity: T, View: V } = require('react-native');
  return {
    VoiceDictationPanel: (props: {
      onFieldsReady: (f: object) => void;
      onSaveDraft?: (f: object) => void;
      onFinished?: () => void;
    }) => {
      R.useEffect(() => {
        mockPanelMounts += 1;
      }, []);
      return (
        <V testID="panel">
          <T
            testID="ready"
            onPress={() => {
              props.onFieldsReady({ procedureName: 'Carpal tunnel release', plan: 'Review in two weeks' });
              props.onFinished?.();
            }}
          >
            <X>ready</X>
          </T>
          <T
            testID="draft"
            onPress={() => {
              props.onSaveDraft?.({ diagnosis: 'Made-up diagnosis' });
              props.onFinished?.();
            }}
          >
            <X>draft</X>
          </T>
        </V>
      );
    },
  };
});

beforeEach(() => {
  mockPanelMounts = 0;
  mockTabBar.hideTabBar.mockClear();
  mockTabBar.showTabBar.mockClear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('TryDictationScreen', () => {
  it('shows the panel and the result of a finished try, then starts the panel again', () => {
    const { getByTestId } = render(<TryDictationScreen />);
    expect(getByTestId('try-dictation-screen')).toBeTruthy();
    expect(mockPanelMounts).toBe(1);

    fireEvent.press(getByTestId('ready'));
    expect(Alert.alert).toHaveBeenCalledWith(
      'Test Result',
      'Procedure: Carpal tunnel release\n\nPlan: Review in two weeks',
    );
    expect(mockPanelMounts).toBe(2);
    // Still on the screen.
    expect(getByTestId('panel')).toBeTruthy();
  });

  it('Save draft in the try shows the text too', () => {
    const { getByTestId } = render(<TryDictationScreen />);
    fireEvent.press(getByTestId('draft'));
    expect(Alert.alert).toHaveBeenCalledWith('Test Result', 'Diagnosis: Made-up diagnosis');
  });

  it('hides the tab bar while in front and shows it again when it leaves', () => {
    const { unmount } = render(<TryDictationScreen />);
    expect(mockTabBar.hideTabBar).toHaveBeenCalledWith('try-dictation');
    act(() => mockBlur?.());
    expect(mockTabBar.showTabBar).toHaveBeenCalledWith('try-dictation');
    unmount();
  });
});

describe('dictationTryText', () => {
  it('lists the dictated fields in note order', () => {
    expect(dictationTryText({ plan: 'P', notes: 'N', diagnosis: 'D', procedureName: 'X' })).toBe(
      'Procedure: X\n\nDiagnosis: D\n\nNotes: N\n\nPlan: P',
    );
  });

  it('says so when nothing was captured', () => {
    expect(dictationTryText({})).toBe('No fields were captured.');
    expect(dictationTryText({ notes: '' })).toBe('No fields were captured.');
  });
});
