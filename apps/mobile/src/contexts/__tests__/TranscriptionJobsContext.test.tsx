// Call-transcription jobs run only for the person who recorded them, on that server
// (edge audit ST-7). The provider runs for real; native modules and the note write are mocked.
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { TranscriptionJobsProvider, useTranscriptionJobs } from '../TranscriptionJobsContext';
import {
  listJobs,
  saveJob,
  type TranscriptionJob,
} from '../../components/patient-chart/video-call/hooks/useCallTranscriptionJobs';
import { sessionEvents } from '../../services/sessionEvents';

jest.mock('../../utils/mmkv', () => {
  const memory = new Map<string, string>();
  return {
    storage: {
      getString: (key: string) => memory.get(key),
      set: (key: string, value: string) => memory.set(key, value),
      remove: (key: string) => memory.delete(key),
      getAllKeys: () => Array.from(memory.keys()),
    },
    __memory: memory,
  };
});
jest.mock('../../native/NativeCallTranscription', () => ({
  CallTranscription: {
    isModuleAvailable: () => true,
    addListener: () => ({ remove: () => {} }),
    transcribe: jest.fn(() => new Promise(() => {})),
    discardRecording: jest.fn(async () => {}),
  },
}));
jest.mock('../../components/patient-chart/notes/voice-dictation/medicalVocabulary', () => ({
  ORTHOPEDIC_VOCABULARY: [],
}));
jest.mock('../../hooks/useNotes', () => {
  const mutations = { createNote: jest.fn(async () => 'note-1') };
  return { useNoteMutations: () => mutations };
});
jest.mock('../DownloadProgressContext', () => {
  const download = { register: jest.fn(), update: jest.fn(), complete: jest.fn() };
  return { useDownloadProgress: () => download };
});
jest.mock('../../services/PushNotificationService', () => ({
  pushNotificationService: { displayNotification: jest.fn(async () => {}) },
}));
jest.mock('../AuthContext', () => {
  const auth = { current: { user: null as any } };
  return { useAuth: () => auth.current, __auth: auth };
});
jest.mock('../../hooks/powersync/usePowerSync', () => ({ usePowerSyncReady: () => true }));
jest.mock('../../config', () => ({
  getActiveBaseUrl: () => 'https://emr.example.org',
  getApiUrl: (path: string) => `https://emr.example.org/api${path}`,
}));

const { __auth: auth } = jest.requireMock('../AuthContext');
const { __memory: memory } = jest.requireMock('../../utils/mmkv');
const { CallTranscription } = jest.requireMock('../../native/NativeCallTranscription');

function job(jobId: string, owner: Partial<TranscriptionJob>): TranscriptionJob {
  return {
    jobId,
    sessionId: `session-${jobId}`,
    patientId: 'patient-1',
    patientEmail: 'p@example.org',
    patientName: 'Test Patient',
    doctorPath: '/tmp/d.wav',
    patientPath: '/tmp/p.wav',
    doctorLocale: 'en-US',
    patientLocale: 'ar-JO',
    languageSupported: true,
    callStartedAt: '2026-12-01T10:00:00.000Z',
    durationSeconds: 60,
    droppedFrames: 0,
    status: 'pending',
    attempts: 0,
    ...owner,
  };
}

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TranscriptionJobsProvider>{children}</TranscriptionJobsProvider>
);

beforeEach(() => {
  memory.clear();
  jest.clearAllMocks();
  auth.current = { user: null };
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

it('runs nothing and shows nothing while signed out', async () => {
  saveJob(job('a1', { ownerUserId: 'doc-a', server: 'https://emr.example.org' }));
  const { result } = renderHook(() => useTranscriptionJobs(), { wrapper });
  await act(async () => {});

  expect(CallTranscription.transcribe).not.toHaveBeenCalled();
  expect(result.current.jobs).toEqual([]);
});

it("runs and shows only the signed-in person's jobs on this server", async () => {
  saveJob(job('a1', { ownerUserId: 'doc-a', server: 'https://emr.example.org' }));
  saveJob(job('b1', { ownerUserId: 'doc-b', server: 'https://emr.example.org' }));
  saveJob(job('a2', { ownerUserId: 'doc-a', server: 'https://other.example.org' }));
  saveJob(job('old', { authorId: 'doc-a' }));
  auth.current = { user: { id: 'doc-a', authorized: true } };

  const { result } = renderHook(() => useTranscriptionJobs(), { wrapper });

  await waitFor(() => expect(CallTranscription.transcribe).toHaveBeenCalledTimes(2));
  const ran = CallTranscription.transcribe.mock.calls.map((c: any[]) => c[0].jobId).sort();
  expect(ran).toEqual(['a1', 'old']);
  expect(result.current.jobs.map((j) => j.jobId).sort()).toEqual(['a1', 'old']);
});

it('stamps a new job with the session that queued it', async () => {
  auth.current = { user: { id: 'doc-a', authorized: true } };
  const { result } = renderHook(() => useTranscriptionJobs(), { wrapper });
  await act(async () => {
    result.current.enqueue(job('n1', { authorId: 'doc-a' }));
  });

  expect(listJobs()[0]).toMatchObject({
    jobId: 'n1',
    ownerUserId: 'doc-a',
    server: 'https://emr.example.org',
  });
});

it("never retries or dismisses another person's job", async () => {
  saveJob(job('b1', { ownerUserId: 'doc-b', server: 'https://emr.example.org', status: 'failed' }));
  auth.current = { user: { id: 'doc-a', authorized: true } };
  const { result } = renderHook(() => useTranscriptionJobs(), { wrapper });
  await act(async () => {
    result.current.retry('b1');
    result.current.dismiss('b1');
  });

  expect(CallTranscription.transcribe).not.toHaveBeenCalled();
  expect(listJobs().map((j) => j.jobId)).toEqual(['b1']);
});

it('deletes every job and its recording when the local data is cleared', async () => {
  saveJob(job('a1', { ownerUserId: 'doc-a', server: 'https://emr.example.org', status: 'failed' }));
  saveJob(job('b1', { ownerUserId: 'doc-b', server: 'https://emr.example.org', status: 'failed' }));
  renderHook(() => useTranscriptionJobs(), { wrapper });

  await act(async () => {
    sessionEvents.emitLocalDataCleared();
  });

  expect(listJobs()).toEqual([]);
  expect(CallTranscription.discardRecording).toHaveBeenCalledWith('session-a1');
  expect(CallTranscription.discardRecording).toHaveBeenCalledWith('session-b1');
});
