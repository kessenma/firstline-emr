// apps/web/lib/demo/errors.ts
//
// Thrown by a sender that refuses to act on a demo server (today: file
// uploads). It carries the answer both clients already understand
// (docs/features/demo-mode-contract.md, section 3), so whoever catches it can
// reply with `error.status` and `error.body` as they are.

import {
  DEMO_BLOCKED_MESSAGE,
  demoBlockedBody,
  type DemoBlockedBody,
} from "@firstline/shared/demo";

export class DemoBlockedError extends Error {
  readonly status = 403;
  readonly body: DemoBlockedBody = demoBlockedBody();

  /** `action` is for logs only, e.g. "upload". It is never sent to a client. */
  constructor(readonly action?: string) {
    super(DEMO_BLOCKED_MESSAGE);
    this.name = "DemoBlockedError";
  }
}

/** By name as well as by class: a bundler can load this module twice. */
export function isDemoBlockedError(error: unknown): error is DemoBlockedError {
  return (
    error instanceof DemoBlockedError ||
    (error instanceof Error && error.name === "DemoBlockedError")
  );
}
