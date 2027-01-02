// Tells the parent what a dictation view holds right now, for the crash-safe draft
// (useDictationDraftAutosave). Includes the sentence being spoken in the current field.
//
// Reports only changes after the view has mounted: a view that opens with a draft's text (or a
// tab switch) has nothing new to write yet.

import { useEffect, useMemo, useRef } from 'react';
import type { DictationResult } from './useVoiceDictation';
import { cleanDictation, dictationKey, withLiveText, type DictatedField } from './dictationDraft';

export type DictationChangeHandler = (fields: DictationResult, currentField: DictatedField) => void;

interface DictationReportInput {
  values: Record<DictatedField, string>;
  currentField: DictatedField;
  /** The recognizer's partial text for the current field ('' when none). */
  live: string;
  /** True while the recognizer is listening for the current field. */
  listening: boolean;
  /** Where the spoken sentence goes in the field (Guided's Insert mode = 'prepend'). */
  placement?: 'append' | 'prepend';
  onChange?: DictationChangeHandler;
}

/** Returns the current text (live sentence included), and reports each change to onChange. */
export function useDictationReport({
  values,
  currentField,
  live,
  listening,
  placement = 'append',
  onChange,
}: DictationReportInput): DictationResult {
  // When a field's text grows while the partial text stays the same, the partial was just
  // committed into the field: leave it out until the recognizer sends new text, or the
  // sentence would be counted twice.
  const committedLiveRef = useRef<string | null>(null);
  const prevFieldTextRef = useRef({ field: currentField, text: values[currentField] });
  const prevLiveRef = useRef(live);

  const fieldText = values[currentField];
  const prev = prevFieldTextRef.current;
  if (live !== prevLiveRef.current) {
    committedLiveRef.current = null;
  } else if (prev.field === currentField && prev.text !== fieldText && live) {
    committedLiveRef.current = live;
  }
  prevFieldTextRef.current = { field: currentField, text: fieldText };
  prevLiveRef.current = live;

  const useLive = listening && !!live && committedLiveRef.current !== live;
  const fields = useMemo(
    () => (useLive ? withLiveText(values, currentField, live, placement) : cleanDictation(values)),
    [useLive, values, currentField, live, placement],
  );

  const key = dictationKey(fields);
  const mountedRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    onChangeRef.current?.(fields, currentField);
    // `fields` changes whenever `key` does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, currentField]);

  return fields;
}
