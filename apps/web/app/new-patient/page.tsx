// pages/new-patient.tsx
"use client"

import React from "react";
import NewPatientTimeline from "../../components/telegram-patient/aboutPage/NewPatientTimeline";

export default function NewPatientPage() {
    return (
        // The drawing behind the steps is wider than the page. It is cut at the page's edge here,
        // so the page no longer scrolls sideways (594 px wide on a 390 px phone before).
        <div className="relative" style={{ overflowX: "clip" }}>
            <NewPatientTimeline />
        </div>
    );
}


