// apps/mobile/src/components/patient-chart/ChartConflictResolve.tsx
//
// The Resolve button on a chart's care team conflict banner, for admins (admin parity M6a). It
// opens the admin section's sheet for this patient's open conflict; once the server takes it
// the banner goes with the next sync. Mounted only while an admin looks at a chart with a
// conflict, so other charts run none of its queries.

import React, { useState } from 'react';
import type { CareTeamConflict } from '@firstline/shared/patient';
import { Button } from '../ui/Button';
import { CHROME_MAX_FONT_SCALE } from '../../utils/textScale';
import { ResolveConflictSheet } from '../admin/sections/careTeamConflicts/ResolveConflictSheet';
import { useConflictItems, useResolveConflict } from '../../viewModels/admin/useCareTeamConflictsViewModel';

export function ChartConflictResolve({ conflicts }: { conflicts: readonly CareTeamConflict[] }) {
  const items = useConflictItems(conflicts);
  const [openId, setOpenId] = useState<string | null>(null);
  const { resolvingId, error, clearError, resolve } = useResolveConflict();
  const first = items[0];
  const open = items.find(i => i.id === openId) ?? null;
  if (!first) return null;

  const close = () => {
    setOpenId(null);
    clearError();
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onPress={() => setOpenId(first.id)}
        maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
        testID="chart-conflict-resolve"
      >
        Resolve
      </Button>
      <ResolveConflictSheet
        conflict={open}
        resolving={!!open && resolvingId === open.id}
        error={error}
        onClose={close}
        onResolve={(winner, notes) => (open ? resolve(open.id, winner, notes) : Promise.resolve(false))}
      />
    </>
  );
}
