// apps/web/components/adminDashboard/shared/AccountTabs.tsx
//
// All / Clinicians / Triage above an admin user list, each with its count (the phone's
// Existing Users tabs). Rules and words: lib/admin/accountTabs.ts.
'use client';

import React from 'react';
import { Button } from '@/components/ui/button';
import { ACCOUNT_TABS, accountTabLabel, type AccountTab, type AccountTabCounts } from '@/lib/admin/accountTabs';

interface AccountTabsProps {
    value: AccountTab;
    onChange: (tab: AccountTab) => void;
    /** Leave out while the counts are not known yet. */
    counts?: AccountTabCounts;
    /** Names the group for screen readers, e.g. "Show existing users". */
    label: string;
}

export function AccountTabs({ value, onChange, counts, label }: AccountTabsProps) {
    return (
        <div role="group" aria-label={label} className="flex flex-wrap gap-2">
            {ACCOUNT_TABS.map((tab) => {
                const active = tab === value;
                return (
                    <Button
                        key={tab}
                        type="button"
                        intent={active ? 'primary' : 'outline'}
                        size="sm"
                        aria-pressed={active}
                        data-account-tab={tab}
                        onClick={() => onChange(tab)}
                    >
                        {accountTabLabel(tab)}
                        {counts && (
                            <span
                                className={`ml-2 min-w-6 rounded px-1.5 text-xs font-bold tabular-nums ${
                                    active ? 'bg-background text-primary' : 'bg-primary/10 text-primary'
                                }`}
                            >
                                {counts[tab]}
                            </span>
                        )}
                    </Button>
                );
            })}
        </div>
    );
}
