// What a dictation view reports for the crash-safe draft (useDictationReport): the live sentence
// in the current field, never counted twice, and nothing on mount.
import { renderHook } from '@testing-library/react-native';
import { useDictationReport } from '../useDictationReport';
import type { DictatedField } from '../dictationDraft';

type Props = {
  values: Record<DictatedField, string>;
  currentField: DictatedField;
  live: string;
  listening: boolean;
};

const EMPTY = { procedureName: '', diagnosis: '', notes: '', plan: '' };

function setup(initial: Props) {
  const onChange = jest.fn();
  const hook = renderHook((p: Props) => useDictationReport({ ...p, onChange }), {
    initialProps: initial,
  });
  return { ...hook, onChange };
}

describe('useDictationReport', () => {
  it('reports nothing for the text a view opens with', () => {
    const { onChange, result } = setup({
      values: { ...EMPTY, procedureName: 'ORIF' },
      currentField: 'diagnosis',
      live: '',
      listening: false,
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(result.current).toEqual({ procedureName: 'ORIF' });
  });

  it('reports the sentence being spoken in the current field', () => {
    const { onChange, rerender } = setup({
      values: { ...EMPTY, procedureName: 'ORIF' },
      currentField: 'diagnosis',
      live: '',
      listening: true,
    });
    rerender({ values: { ...EMPTY, procedureName: 'ORIF' }, currentField: 'diagnosis', live: 'distal', listening: true });
    expect(onChange).toHaveBeenLastCalledWith({ procedureName: 'ORIF', diagnosis: 'distal' }, 'diagnosis');
  });

  it('does not count a sentence twice when it is committed into the field', () => {
    const values = { ...EMPTY, procedureName: 'ORIF' };
    const { onChange, rerender, result } = setup({
      values,
      currentField: 'diagnosis',
      live: '',
      listening: true,
    });
    rerender({ values, currentField: 'diagnosis', live: 'distal radius next', listening: true });
    // The trigger word commits the text while the recognizer still shows the old partial.
    const committed = { ...values, diagnosis: 'distal radius' };
    rerender({ values: committed, currentField: 'diagnosis', live: 'distal radius next', listening: true });
    expect(result.current).toEqual({ procedureName: 'ORIF', diagnosis: 'distal radius' });
    expect(onChange).toHaveBeenLastCalledWith({ procedureName: 'ORIF', diagnosis: 'distal radius' }, 'diagnosis');
    // New speech counts again.
    rerender({ values: committed, currentField: 'diagnosis', live: 'fracture', listening: true });
    expect(result.current.diagnosis).toBe('distal radius fracture');
  });

  it('leaves the partial out when not listening, and reports a field move', () => {
    const values = { ...EMPTY, procedureName: 'ORIF' };
    const { onChange, rerender } = setup({
      values,
      currentField: 'procedureName',
      live: 'stale',
      listening: false,
    });
    rerender({ values, currentField: 'diagnosis', live: 'stale', listening: false });
    expect(onChange).toHaveBeenLastCalledWith({ procedureName: 'ORIF' }, 'diagnosis');
  });
});
