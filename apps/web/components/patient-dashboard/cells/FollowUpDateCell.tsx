"use client"

import { clinicalDateOr } from "@firstline/shared/i18n";
import type React from "react"

interface FollowUpDateCellProps {
    value: string
    item: any
}

export const FollowUpDateCell: React.FC<FollowUpDateCellProps> = ({ value, item }) => {
    // Format the date for display
    const formattedDate = clinicalDateOr(new Date(value).toLocaleString(), new Date(value), "dateTime")

    return <div className="whitespace-nowrap text-sm tabular-nums">{formattedDate}</div>
}

