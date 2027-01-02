// Settings > Voice commands (VoiceCommandsScreen.tsx), with the real hook and an in-memory store.
// Held here:
// - one row of pills per command (next, back, stop, redo, save), suggested words marked;
// - Edit shows an x on every pill, suggested ones too, and a field to add a word;
// - the last word of a command has no x, and the screen says why;
// - a word of another command is refused with the reason; adding "weiter" works;
// - Restore suggested words (per command) and Restore all (after a question);
// - words in another language can be added, the app's language offered first;
// - what was chosen is still there when the screen is opened again.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';

jest.mock('../../../utils/mmkv', () => {
  const memory = new Map<string, string>();
  return {
    __memory: memory,
    storage: {
      getString: (key: string) => memory.get(key),
      set: (key: string, value: string) => memory.set(key, String(value)),
      remove: (key: string) => memory.delete(key),
    },
  };
});
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-a' } }) }));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('../../../hooks/useBottomChrome', () => ({ useBottomChromeInset: () => 0 }));
const mockLanguage = { lang: 'en' };
jest.mock('../../../i18n', () => ({ useLanguageState: () => mockLanguage }));
jest.mock('react-native-safe-area-context', () => {
  const { View: V } = require('react-native');
  return { SafeAreaView: V, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

import VoiceCommandsScreen, { commandTitle, refusalText } from '../VoiceCommandsScreen';
import { resetCommandWordsCacheForTests } from '../../../services/voiceCommandWordsStore';
import { DEFAULT_COMMAND_WORDS, VOICE_COMMANDS } from '../../../utils/voiceCommandWords';

const memory = jest.requireMock('../../../utils/mmkv').__memory as Map<string, string>;

beforeEach(() => {
  memory.clear();
  resetCommandWordsCacheForTests();
  mockLanguage.lang = 'en';
});
afterEach(() => {
  jest.restoreAllMocks();
});

const pillsOf = (view: ReturnType<typeof render>, command: string) =>
  view
    .getAllByTestId(new RegExp(`^pill-${command}-`))
    .map((p) => String(p.props.testID).slice(`pill-${command}-`.length));

describe('VoiceCommandsScreen', () => {
  it('shows every command with its suggested words, marked as suggested, and no x outside Edit', () => {
    const view = render(<VoiceCommandsScreen />);
    for (const command of VOICE_COMMANDS) {
      expect(view.getByText(commandTitle(command))).toBeTruthy();
      expect(pillsOf(view, command)).toEqual(DEFAULT_COMMAND_WORDS[command]);
    }
    expect(view.getByLabelText('next, suggested')).toBeTruthy();
    expect(view.queryByTestId('remove-next-next')).toBeNull();
    expect(view.queryByTestId('add-input-next')).toBeNull();
  });

  it('Edit: adds "weiter", removes a suggested word, restores the suggested words', () => {
    const view = render(<VoiceCommandsScreen />);
    fireEvent.press(view.getByTestId('voice-commands-edit'));

    fireEvent.changeText(view.getByTestId('add-input-next'), 'Weiter');
    fireEvent.press(view.getByTestId('add-next'));
    expect(pillsOf(view, 'next')).toEqual([...DEFAULT_COMMAND_WORDS.next, 'weiter']);
    // An own word is not marked as suggested.
    expect(view.queryByLabelText('weiter, suggested')).toBeNull();

    fireEvent.press(view.getByTestId('remove-next-done'));
    expect(pillsOf(view, 'next')).not.toContain('done');

    fireEvent.press(view.getByTestId('restore-next'));
    expect(pillsOf(view, 'next')).toEqual(DEFAULT_COMMAND_WORDS.next);
    expect(view.queryByTestId('restore-next')).toBeNull();
  });

  it('the last word of a command has no x, and the screen says why', () => {
    const view = render(<VoiceCommandsScreen />);
    fireEvent.press(view.getByTestId('voice-commands-edit'));
    fireEvent.press(view.getByTestId('remove-back-previous field'));
    expect(pillsOf(view, 'back')).toEqual(['go back']);
    expect(view.queryByTestId('remove-back-go back')).toBeNull();
    const card = within(view.getByTestId('voice-command-back'));
    expect(card.getByText('Every command keeps at least one word. Add another word first.')).toBeTruthy();
  });

  it('refuses a word another command holds, with the reason', () => {
    const view = render(<VoiceCommandsScreen />);
    fireEvent.press(view.getByTestId('voice-commands-edit'));
    fireEvent.changeText(view.getByTestId('add-input-next'), 'stop');
    fireEvent.press(view.getByTestId('add-next'));
    expect(view.getByText(refusalText({ ok: false, reason: 'otherCommand', other: 'stop' })!)).toBeTruthy();
    expect(pillsOf(view, 'next')).toEqual(DEFAULT_COMMAND_WORDS.next);
  });

  it('Restore all asks first, then gives every command its suggested words', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const view = render(<VoiceCommandsScreen />);
    fireEvent.press(view.getByTestId('voice-commands-edit'));
    fireEvent.changeText(view.getByTestId('add-input-save'), 'speichern');
    fireEvent.press(view.getByTestId('add-save'));
    fireEvent.press(view.getByTestId('restore-all'));
    expect(pillsOf(view, 'save')).toContain('speichern');
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    expect(buttons.map((b) => b.text)).toEqual(['Cancel', 'Restore']);
    act(() => buttons.find((b) => b.text === 'Restore')!.onPress!());
    expect(pillsOf(view, 'save')).toEqual(DEFAULT_COMMAND_WORDS.save);
  });

  it('adds words in another language, the app language offered first', () => {
    mockLanguage.lang = 'de';
    const view = render(<VoiceCommandsScreen />);
    const offers = view.getAllByTestId(/^language-/).map((b) => b.props.testID);
    expect(offers[0]).toBe('language-de');
    expect(offers).toHaveLength(4);
    fireEvent.press(view.getByTestId('language-de'));
    expect(pillsOf(view, 'next')).toContain('weiter');
    expect(pillsOf(view, 'back')).toContain('zurück');
    expect(view.getByText(/^Added \d+ words in Deutsch\.$/)).toBeTruthy();
    fireEvent.press(view.getByTestId('language-de'));
    expect(view.getByText('The words in Deutsch are already here.')).toBeTruthy();
  });

  it('what was chosen is still there when the screen opens again', () => {
    const first = render(<VoiceCommandsScreen />);
    fireEvent.press(first.getByTestId('voice-commands-edit'));
    fireEvent.changeText(first.getByTestId('add-input-next'), 'weiter');
    fireEvent.press(first.getByTestId('add-next'));
    first.unmount();
    resetCommandWordsCacheForTests(); // as after a restart: read from the store again
    const again = render(<VoiceCommandsScreen />);
    expect(pillsOf(again, 'next')).toContain('weiter');
  });
});
