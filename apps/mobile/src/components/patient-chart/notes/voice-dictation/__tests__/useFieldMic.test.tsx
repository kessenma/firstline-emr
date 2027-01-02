// The mic on each note form field (useFieldMic + FieldMicButton) with a stand-in speech engine:
// words reach the field live through the form's onChange (so autosave sees them), only one
// field listens at a time, and every way of stopping keeps the words.
import React, { useState } from 'react';
import { AppState, Text } from 'react-native';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

type Ended = (reason: string, finalText: string) => void;

// A speech engine driven by the test: the same shape as useSpeechToTextEngine.
jest.mock('../useSpeechToTextEngine', () => {
  const ReactInMock = require('react');
  const engine = {
    ready: true,
    permitted: true,
    finalText: '',
    starts: 0,
    stops: 0,
    cancels: 0,
    onEnded: null as any,
    setPartial: null as any,
    setListening: null as any,
  };
  return {
    __engine: engine,
    useSpeechToTextEngine: (options?: { onSessionEnded?: any }) => {
      const [partialResult, setPartial] = ReactInMock.useState('');
      const [isListening, setListening] = ReactInMock.useState(false);
      const [error, setError] = ReactInMock.useState(null);
      engine.onEnded = options?.onSessionEnded ?? null;
      engine.setPartial = setPartial;
      engine.setListening = setListening;
      return {
        isReady: engine.ready,
        isListening,
        partialResult,
        audioLevel: 0,
        error,
        startListening: async () => {
          engine.starts += 1;
          setError(null);
          setPartial('');
          if (!engine.permitted) {
            setError('Microphone access denied. Enable it in Settings.');
            return;
          }
          setListening(true);
        },
        stopListening: async () => {
          engine.stops += 1;
          setListening(false);
          return engine.finalText;
        },
        cancelListening: () => {
          engine.cancels += 1;
          setListening(false);
          setPartial('');
        },
      };
    },
  };
});

import { useFieldMic } from '../useFieldMic';
import { FieldMicButton, FieldMicProvider } from '../FieldMicButton';
import { ThemeProvider } from '../../../../../contexts/ThemeContext';

const engine = jest.requireMock('../useSpeechToTextEngine').__engine as {
  ready: boolean;
  permitted: boolean;
  finalText: string;
  starts: number;
  stops: number;
  cancels: number;
  onEnded: null | Ended;
  setPartial: (t: string) => void;
  setListening: (l: boolean) => void;
};

beforeEach(() => {
  Object.assign(engine, { ready: true, permitted: true, finalText: '', starts: 0, stops: 0, cancels: 0 });
});

/** A form field's value and the writes the mic made to it. */
function field(initial: string) {
  const f = {
    value: initial,
    writes: [] as string[],
    write: (text: string) => {
      f.value = text;
      f.writes.push(text);
    },
  };
  return f;
}

async function speak(text: string) {
  await act(async () => {
    engine.setPartial(text);
  });
}

describe('useFieldMic', () => {
  test('tap: live words go into the field after its text; tap again keeps the final text', async () => {
    const { result } = renderHook(() => useFieldMic());
    const notes = field('Left knee.');
    await act(() => result.current.toggle('notes', notes.value, notes.write));
    expect(result.current.activeField).toBe('notes');
    expect(engine.starts).toBe(1);

    await speak('Swelling');
    await speak('Swelling since Monday');
    expect(notes.writes).toEqual(['Left knee. Swelling', 'Left knee. Swelling since Monday']);

    engine.finalText = 'Swelling since Monday morning';
    await act(() => result.current.toggle('notes', notes.value, notes.write));
    expect(engine.stops).toBe(1);
    expect(result.current.activeField).toBeNull();
    expect(notes.value).toBe('Left knee. Swelling since Monday morning');
  });

  test('silence ends the session and keeps the words', async () => {
    const { result } = renderHook(() => useFieldMic());
    const plan = field('');
    await act(() => result.current.toggle('plan', plan.value, plan.write));
    await speak('ice and rest');
    await act(async () => {
      engine.setListening(false);
      engine.onEnded?.('silence', 'ice and rest for a week');
    });
    expect(result.current.activeField).toBeNull();
    expect(plan.value).toBe('ice and rest for a week');
  });

  test('a stop whose final text is empty keeps the last live words', async () => {
    const { result } = renderHook(() => useFieldMic());
    const plan = field('');
    await act(() => result.current.toggle('plan', plan.value, plan.write));
    await speak('ice and rest');
    engine.finalText = '';
    await act(() => result.current.stop());
    expect(plan.value).toBe('ice and rest');
    expect(plan.writes).toEqual(['ice and rest']);
  });

  test("another field's mic stops the first (words kept) and starts the second", async () => {
    const { result } = renderHook(() => useFieldMic());
    const notes = field('');
    const plan = field('Rest.');
    await act(() => result.current.toggle('notes', notes.value, notes.write));
    await speak('swollen');
    engine.finalText = 'swollen knee';
    await act(() => result.current.toggle('plan', plan.value, plan.write));
    expect(notes.value).toBe('swollen knee');
    expect(result.current.activeField).toBe('plan');
    expect(engine.stops).toBe(1);
    expect(engine.starts).toBe(2);

    await speak('ice');
    expect(plan.value).toBe('Rest. ice');
    expect(notes.value).toBe('swollen knee');
  });

  test('no permission: the mic goes off, the field is untouched and the reason is kept', async () => {
    engine.permitted = false;
    const { result } = renderHook(() => useFieldMic());
    const notes = field('Left knee.');
    await act(() => result.current.toggle('notes', notes.value, notes.write));
    expect(result.current.activeField).toBeNull();
    expect(result.current.error).toMatch(/Microphone access denied/);
    expect(notes.writes).toEqual([]);
  });

  test('typing into the listening field stops the mic and nothing more is written', async () => {
    const { result } = renderHook(() => useFieldMic());
    const notes = field('');
    await act(() => result.current.toggle('notes', notes.value, notes.write));
    await speak('swollen');
    // The form hands back the mic's own write: still listening.
    act(() => result.current.fieldChanged('notes', 'swollen'));
    expect(result.current.activeField).toBe('notes');
    // The person types.
    act(() => result.current.fieldChanged('notes', 'swollen, tender'));
    expect(result.current.activeField).toBeNull();
    expect(engine.cancels).toBe(1);
    await speak('swollen knee');
    expect(notes.writes).toEqual(['swollen']);
  });

  test('a field leaving the screen, the app going to the background, or the form closing turns the mic off', async () => {
    const listeners: Array<(s: string) => void> = [];
    // The preset's AppState is a jest.fn already: replace it for this one subscription only.
    (AppState.addEventListener as jest.Mock).mockImplementationOnce((_: string, fn: (s: string) => void) => {
      listeners.push(fn);
      return { remove: jest.fn() };
    });
    const { result, unmount } = renderHook(() => useFieldMic());
    const notes = field('');

    await act(() => result.current.toggle('notes', notes.value, notes.write));
    act(() => result.current.release('plan'));
    expect(result.current.activeField).toBe('notes');
    act(() => result.current.release('notes'));
    expect(result.current.activeField).toBeNull();
    expect(engine.cancels).toBe(1);

    await act(() => result.current.toggle('notes', notes.value, notes.write));
    await speak('swollen');
    await act(async () => listeners.forEach((fn) => fn('inactive')));
    expect(result.current.activeField).toBe('notes');
    await act(async () => listeners.forEach((fn) => fn('background')));
    expect(result.current.activeField).toBeNull();
    expect(notes.value).toBe('swollen');

    await act(() => result.current.toggle('notes', notes.value, notes.write));
    const cancelsBefore = engine.cancels;
    unmount();
    expect(engine.cancels).toBe(cancelsBefore + 1);
  });
});

describe('FieldMicButton', () => {
  function Form() {
    const [note, setNote] = useState({ notes: 'Left knee.', plan: '' });
    const onChange = (name: 'notes' | 'plan', value: string) => setNote((n) => ({ ...n, [name]: value }));
    return (
      <>
        <FieldMicButton field="notes" label="Notes" value={note.notes} onChange={onChange} />
        <FieldMicButton field="plan" label="Plan" value={note.plan} onChange={onChange} />
        <Text testID="notes-value">{note.notes}</Text>
      </>
    );
  }

  function renderForm(withProvider = true) {
    return render(
      <ThemeProvider>{withProvider ? <FieldMicProvider><Form /></FieldMicProvider> : <Form />}</ThemeProvider>,
    );
  }

  test('each field has a mic; tapping one dictates into that field through its onChange', async () => {
    renderForm();
    expect(screen.getByLabelText('Dictate into Notes')).toBeTruthy();
    expect(screen.getByLabelText('Dictate into Plan')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Dictate into Notes'));
    });
    expect(screen.getByLabelText('Stop dictating into Notes')).toBeTruthy();
    expect(screen.getByLabelText('Dictate into Plan')).toBeTruthy();

    await speak('Swelling');
    expect(screen.getByTestId('notes-value').props.children).toBe('Left knee. Swelling');
    // The form's new value came back to the button: still the mic's own text, still listening.
    expect(screen.getByLabelText('Stop dictating into Notes')).toBeTruthy();

    engine.finalText = 'Swelling since Monday';
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Stop dictating into Notes'));
    });
    expect(screen.getByTestId('notes-value').props.children).toBe('Left knee. Swelling since Monday');
    expect(screen.getByLabelText('Dictate into Notes')).toBeTruthy();
  });

  test('no mic without the provider or where speech recognition cannot run', () => {
    renderForm(false);
    expect(screen.queryByLabelText('Dictate into Notes')).toBeNull();
    screen.unmount();
    engine.ready = false;
    renderForm();
    expect(screen.queryByLabelText('Dictate into Notes')).toBeNull();
  });
});
