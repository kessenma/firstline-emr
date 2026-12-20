import { jobBelongsTo, jobsForSession, stampJob } from '../transcriptionJobScope';

const session = { userId: 'doc-a', server: 'https://emr.example.org' };

describe('jobBelongsTo', () => {
  it('runs a job for the person and server that queued it', () => {
    expect(jobBelongsTo({ ownerUserId: 'doc-a', server: 'https://emr.example.org' }, session)).toBe(true);
  });

  it('compares servers by address, not spelling', () => {
    expect(jobBelongsTo({ ownerUserId: 'doc-a', server: 'https://EMR.example.org/' }, session)).toBe(true);
  });

  it('never runs while nobody is signed in', () => {
    expect(jobBelongsTo({ ownerUserId: 'doc-a', server: 'https://emr.example.org' }, null)).toBe(false);
  });

  it("never runs another person's job", () => {
    expect(jobBelongsTo({ ownerUserId: 'doc-b', server: 'https://emr.example.org' }, session)).toBe(false);
  });

  it('never runs a job queued on another server', () => {
    expect(jobBelongsTo({ ownerUserId: 'doc-a', server: 'https://other.example.org' }, session)).toBe(false);
  });

  it('falls back to the note author for jobs stored before the owner was', () => {
    expect(jobBelongsTo({ authorId: 'doc-a' }, session)).toBe(true);
    expect(jobBelongsTo({ authorId: 'doc-b' }, session)).toBe(false);
  });

  it('never runs a job without any owner', () => {
    expect(jobBelongsTo({}, session)).toBe(false);
  });
});

describe('jobsForSession', () => {
  it("keeps only this session's jobs", () => {
    const jobs = [
      { jobId: '1', ownerUserId: 'doc-a', server: 'https://emr.example.org' },
      { jobId: '2', ownerUserId: 'doc-b', server: 'https://emr.example.org' },
      { jobId: '3', ownerUserId: 'doc-a', server: 'https://other.example.org' },
    ];
    expect(jobsForSession(jobs, session).map((j) => j.jobId)).toEqual(['1']);
    expect(jobsForSession(jobs, null)).toEqual([]);
  });
});

describe('stampJob', () => {
  it('stores the session with the job', () => {
    expect(stampJob({ jobId: '1', authorId: 'doc-a' }, session)).toEqual({
      jobId: '1',
      authorId: 'doc-a',
      ownerUserId: 'doc-a',
      server: 'https://emr.example.org',
    });
  });

  it('leaves the job as it is without a session', () => {
    const job = { jobId: '1', authorId: 'doc-a' };
    expect(stampJob(job, null)).toBe(job);
  });
});
