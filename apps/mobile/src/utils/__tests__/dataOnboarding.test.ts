// Queued voice model downloads from first setup: the removed Llama ('llm') is dropped.

jest.mock('../mmkv', () => {
  const memory = new Map<string, string>();
  return {
    __memory: memory,
    storage: {
      getString: (k: string) => memory.get(k),
      set: (k: string, v: string) => memory.set(k, v),
      remove: (k: string) => memory.delete(k),
    },
  };
});

import {
  getPendingVoiceModelDownloads,
  setPendingVoiceModelDownloads,
} from '../dataOnboarding';

const memory: Map<string, string> = jest.requireMock('../mmkv').__memory;

describe('pending voice model downloads', () => {
  beforeEach(() => memory.clear());

  it('drops the removed Llama model queued by an older app version', () => {
    memory.set('pending_voice_model_downloads', JSON.stringify(['stt', 'llm', 'tts']));
    expect(getPendingVoiceModelDownloads()).toEqual(['stt', 'tts']);
  });

  it('round-trips the speech pack and voice prompts', () => {
    setPendingVoiceModelDownloads(['tts', 'stt', 'tts']);
    expect(getPendingVoiceModelDownloads()).toEqual(['tts', 'stt']);
    setPendingVoiceModelDownloads([]);
    expect(memory.has('pending_voice_model_downloads')).toBe(false);
  });

  it('keeps the note model under its own name; an old Llama entry never becomes it', () => {
    setPendingVoiceModelDownloads(['stt', 'note-model']);
    expect(getPendingVoiceModelDownloads()).toEqual(['stt', 'note-model']);
    memory.set('pending_voice_model_downloads', JSON.stringify(['llm']));
    expect(getPendingVoiceModelDownloads()).toEqual([]);
  });
});
