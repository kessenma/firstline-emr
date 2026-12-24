// apps/web/components/adminDashboard/sections/existing-users/UserEditLogsViewModel.ts
"use client"

import { accountTypeWord } from "@firstline/shared/patient";
import { clinicalDateOr } from "@firstline/shared/i18n";
import { useState, useMemo } from "react"
import { useSession } from "next-auth/react"
import { useToast } from "@/components/hooks/useToast"
import { useQuery } from "@tanstack/react-query"
import axios from "axios"
import {
    profileLogChangeNote,
    profileLogFieldLabel,
    type ProfileLogChange,
} from "@firstline/shared/user"

// Entries for account type / specialty requests also carry the decision (Phase 6).
type ProfileChange = ProfileLogChange

export interface UserProfileLog {
    _id: string
    userId: string
    changedBy: string
    changedAt: Date
    changes: ProfileChange[]
    isAdminAction: boolean
    userEmail?: string
    userName?: string
}

interface PaginationData {
    total: number
    page: number
    limit: number
    totalPages: number
}

interface LogsResponse {
    logs: UserProfileLog[]
    pagination: PaginationData
}

export function useUserEditLogsViewModel() {
    const { data: session } = useSession()
    const [page, setPage] = useState(1)
    const [limit] = useState(50)
    const { setToast } = useToast()

    // Use React Query for data fetching and caching
    const { data, isLoading, error } = useQuery<LogsResponse>({
        queryKey: ["userProfileLogs", page, limit],
        queryFn: async () => {
            const response = await axios.get(`/api/user-profile-logs?page=${page}&limit=${limit}`)
            return response.data
        },
        enabled: !!session?.user?.isAdmin,
    })

    // Use useMemo for derived values
    const logs = useMemo(() => {
        return data?.logs || []
    }, [data])

    const pagination = useMemo(() => {
        return (
            data?.pagination || {
                total: 0,
                page,
                limit,
                totalPages: 0,
            }
        )
    }, [data, page, limit])

    const handlePageChange = (newPage: number) => {
        setPage(newPage)
    }

    // Format field names for display
    const formatFieldName = (field: string) => profileLogFieldLabel(field)

    // Format values for display. The log keeps the stored values; an account type is shown
    // by its word.
    const formatValue = (value: any, field?: string) => {
        if (value === null || value === undefined) return "None"
        if (field === "accountType" && typeof value === "string") return accountTypeWord(value)
        if (Array.isArray(value)) return value.join(", ") || "None"
        if (typeof value === "object" && value instanceof Date) return clinicalDateOr(new Date(value).toLocaleDateString(), new Date(value))
        if (typeof value === "object") return JSON.stringify(value)
        return String(value)
    }

    return {
        logs,
        isLoading,
        error,
        pagination,
        handlePageChange,
        formatFieldName,
        formatValue,
        changeNote: profileLogChangeNote,
    }
}

