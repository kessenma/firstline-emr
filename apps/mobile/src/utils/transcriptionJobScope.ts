// apps/mobile/src/utils/transcriptionJobScope.ts
//
// Call-transcription jobs outlive the screen and the session that made them (they live in
// MMKV). A job may only run, show or notify for the person who recorded it, signed in to
// the server it was recorded on: it writes a draft note into the open local database and
// names the patient in a notification.

import { isSameServer } from './serverAddress';

/** Who is signed in, where. Null while signed out or still in the waiting room. */
export interface JobSession {
  userId: string;
  server: string;
}

/** The fields of a stored job this reads (see useCallTranscriptionJobs.TranscriptionJob). */
export interface ScopedJob {
  /** Signed-in user when the job was queued. */
  ownerUserId?: string;
  /** Server (base URL) the app pointed at when the job was queued. */
  server?: string;
  /** Note author; the owner for jobs queued before ownerUserId existed. */
  authorId?: string;
}

/**
 * True when the job belongs to this session. Jobs from before the owner was stored fall
 * back to their note author; without a stored server only the person is compared.
 */
export function jobBelongsTo(job: ScopedJob, session: JobSession | null): boolean {
  if (!session) return false;
  const owner = job.ownerUserId ?? job.authorId;
  if (!owner || owner !== session.userId) return false;
  if (job.server && !isSameServer(job.server, session.server)) return false;
  return true;
}

export function jobsForSession<T extends ScopedJob>(jobs: T[], session: JobSession | null): T[] {
  return jobs.filter((job) => jobBelongsTo(job, session));
}

/** The job as stored: with the session that queued it. */
export function stampJob<T extends ScopedJob>(job: T, session: JobSession | null): T {
  if (!session) return job;
  return { ...job, ownerUserId: session.userId, server: session.server };
}
