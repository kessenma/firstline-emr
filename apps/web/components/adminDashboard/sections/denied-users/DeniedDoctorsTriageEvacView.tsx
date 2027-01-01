// apps/web/components/auth/adminDashboard/sections/DeniedDoctorsTriageEvacView.tsx

'use client';

import { clinicalDateOr } from "@firstline/shared/i18n";
import { accountTypeWord } from "@firstline/shared/patient";
import { accountTypeLabel } from "@/lib/i18n/labels";
import React from 'react';
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, CheckSquare, UserRoundPlus } from "lucide-react";
import InfiniteScroll from '@/components/ui/infiniteScroll';
import { Table } from "@/components/ui/Table/Table";
import { useDeniedDoctorsAndTriageViewModel, User } from './DeniedDoctorsTriageEvacViewModel';
import {TableColumn} from "@/components/ui/Table/types";
import { useConfirmAction } from '../useConfirmAction';
import { ConfirmActionDialog } from '../ConfirmActionDialog';
import { personName, reinstateRequest } from '../confirmRequests';
import { AccountTabs } from '../../shared/AccountTabs';
import { emptyAccountTabText } from '@/lib/admin/accountTabs';

export default function DeniedDoctorsTriageEvacView() {
    const {
        deniedUsers,
        accountTab,
        setAccountTab,
        tabCounts,
        loadingDeniedUsers,
        hasMoreDeniedUsers,
        nextDeniedUsers,
        selectedUsers,
        handleCheckboxChange,
        handleReApproveUsers,
        isCountryVisible,
        isDoctorSpecialtyVisible,
        toggleCountryVisibility,
        toggleDoctorSpecialtyVisibility,
    } = useDeniedDoctorsAndTriageViewModel();
    // Reinstating gives the account access again: ask first (same words as the phone).
    const confirm = useConfirmAction();

    const toggleSelectUser = (userId: string) => {
        handleCheckboxChange(userId);
    };

    const columns: TableColumn<User>[] = [
        {
            key: 'select',
            header: '',
            render: (_: any, user: User) => (
                <Checkbox
                    checked={selectedUsers.includes(user.id)}
                    onCheckedChange={() => toggleSelectUser(user.id)}
                />
            ),
        },
        { key: 'firstName', header: 'First Name', width: 'w-1/4' },
        { key: 'lastName', header: 'Last Name', width: 'w-1/4' },
        { key: 'email', header: 'Email', width: 'w-1/4' },
        { key: 'accountType', header: 'User Type', width: 'w-1/4', render: (value: string) => accountTypeLabel(accountTypeWord(value)) },
        {
            key: 'denialDate',
            header: 'Denial Date',
            width: 'w-1/4',
            render: (value: string) => (value ? clinicalDateOr(new Date(value).toLocaleDateString(), new Date(value)) : 'N/A')
        },
        {
            key: 'actions',
            header: 'Actions',
            render: (_: any, user: User) => (
                <Button
                    variant="outline"
                    size="icon"
                    onClick={() =>
                        confirm.ask(
                            reinstateRequest({ name: personName(user, user.email) }, () =>
                                handleReApproveUsers([user.id]),
                            ),
                        )
                    }
                >
                    <UserRoundPlus className="w-5 h-5" />
                </Button>
            ),
        },
        {
            key: 'doctorSpecialty',
            header: 'Clinician Specialty',
            hidden: !isDoctorSpecialtyVisible,
            render: (value: string[] | null | undefined) => (Array.isArray(value) && value.length > 0 ? value.join(', ') : 'N/A')
        },
        {
            key: 'countries',
            header: 'Country',
            hidden: !isCountryVisible,
            render: (value: string[] | undefined) => value?.join(', ') || 'N/A'
        }
    ];


    return (
        <div className="space-y-4">
            <ConfirmActionDialog confirm={confirm} />
            <div className="flex flex-col gap-2 mb-4 sm:flex-row sm:items-center sm:justify-between">
                {/* All / Clinicians / Triage, with counts (as the phone's Existing Users) */}
                <AccountTabs
                    value={accountTab}
                    onChange={setAccountTab}
                    counts={tabCounts}
                    label="Show denied users"
                />
                <div className="flex justify-end space-x-2">
                    <Button
                        onClick={toggleCountryVisibility}
                        variant="outline"
                    >
                        {isCountryVisible ? 'Hide Country' : 'Show Country'}
                    </Button>
                    <Button
                        onClick={toggleDoctorSpecialtyVisibility}
                        variant="outline"
                    >
                        {isDoctorSpecialtyVisible ? 'Hide Clinician Specialty' : 'Show Clinician Specialty'}
                    </Button>
                </div>
            </div>
            <InfiniteScroll
                dataLength={deniedUsers.length}
                next={nextDeniedUsers}
                hasMore={!!hasMoreDeniedUsers}
                isLoading={loadingDeniedUsers}
            >
                <Table
                    data={deniedUsers}
                    columns={columns}
                    backgroundColor="card"
                    textColor="foreground"
                    borderColor="border"
                    headerBackgroundColor="card"
                    headerTextColor="muted-foreground"
                    hoverBackgroundColor="muted"
                    hoverTextColor="foreground"
                    stickyHeader={true}
                />
            </InfiniteScroll>

            {loadingDeniedUsers && (
                <div className="flex justify-center items-center py-4">
                    <Loader2 className="h-8 w-8 animate-spin text-foreground"/>
                </div>
            )}

            {!hasMoreDeniedUsers && deniedUsers.length > 0 && (
                <p className="text-center py-4">No more denied users to load.</p>
            )}

            {deniedUsers.length === 0 && !loadingDeniedUsers && (
                <p className="text-center py-4">{emptyAccountTabText(accountTab, 'No Denied Users found.')}</p>
            )}

            {selectedUsers.length > 0 && (
                <div className="flex justify-center mt-6">
                    <Button
                        onClick={() =>
                            confirm.ask(
                                reinstateRequest({ count: selectedUsers.length }, () =>
                                    handleReApproveUsers(),
                                ),
                            )
                        }
                        variant="submit"
                    >
                        <CheckSquare className="w-5 h-5 mr-2"/> Re-Approve Selected
                    </Button>
                </div>
            )}
        </div>
    );
}
