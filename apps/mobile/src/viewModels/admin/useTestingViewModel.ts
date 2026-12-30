// apps/mobile/src/viewModels/admin/useTestingViewModel.ts
//
// The Testing section (admin parity M6e): reads the overview of test accounts
// (utils/admin/testingSection.ts). `useTestAccountsOn` is the dashboard's question: whether
// to show the section at all. As on the web, a server with test accounts off shows nothing
// of it; a demo never has them on, so the phone doesn't ask there.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TestAccountsOverviewResponse } from '@firstline/shared/test-accounts';
import { fetchTestingOverview } from '../../utils/admin/testingSection';

/** True once the server answered the overview (test accounts on); false otherwise. */
export function useTestAccountsOn(skip: boolean, refreshKey = 0): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (skip) {
      setOn(false);
      return;
    }
    let live = true;
    void fetchTestingOverview().then(answer => {
      // Off, an older server and no connection all hide it; it shows again on the next read.
      if (live) setOn(answer.kind === 'on');
    });
    return () => {
      live = false;
    };
  }, [skip, refreshKey]);
  return on;
}

export interface TestingViewModel {
  loading: boolean;
  error: string | null;
  /** The server answered like an address without a route: switched off since the list was read. */
  off: boolean;
  overview: TestAccountsOverviewResponse | null;
  /** When the overview was read: "unused" marks are counted from it. */
  readAt: Date;
  reload: () => Promise<void>;
}

export function useTestingViewModel(): TestingViewModel {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [off, setOff] = useState(false);
  const [overview, setOverview] = useState<TestAccountsOverviewResponse | null>(null);
  const [readAt, setReadAt] = useState(() => new Date());
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    const answer = await fetchTestingOverview();
    if (!mounted.current) return;
    setLoading(false);
    setReadAt(new Date());
    if (answer.kind === 'on') {
      setOff(false);
      setOverview(answer.overview);
    } else if (answer.kind === 'off') {
      setOff(true);
      setOverview(null);
    } else {
      setError(answer.message);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { loading, error, off, overview, readAt, reload };
}
