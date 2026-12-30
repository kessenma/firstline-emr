// apps/web/components/patient-chart/media-gallery/ImageGallery.tsx
"use client"

import type React from "react"
import { useState } from "react"
import { useParams } from "next/navigation"
import { motion } from "framer-motion"
import TelegramMessagesGalleryView from "./TelegramMessagesGalleryView"
import PatientImageGalleryView from "./PatientImageGalleryView"
import { usePatientDashboard } from "../PatientViewModelContext"
import { ToggleGroup } from "@/components/ui/toggle-group"

const ImageGallery: React.FC = () => {
    const { id } = useParams()
    const { patientInfo } = usePatientDashboard()
    const [selectedView, setSelectedView] = useState<"telegram" | "patient">(
        patientInfo?.telegramChatId ? "telegram" : "patient",
    )

    // Hide Telegram Gallery if there's no Telegram Chat ID
    const filteredTabs = patientInfo?.telegramChatId
        ? [
            { id: "telegram" as const, label: "Telegram Media" },
            { id: "patient" as const, label: "Patient Media" },
        ]
        : [{ id: "patient" as const, label: "Patient Media" }]

    if (!id || typeof id !== "string") {
        return <div className="text-destructive text-center font-bold">Invalid patient ID</div>
    }

    return (
        <div className="bg-card rounded-xl shadow-md p-6 mt-4">
            {/* Which media (a ToggleGroup: a radio card's corner check covered the labels) */}
            <div className="mb-6 flex justify-center">
                <ToggleGroup
                    label="Media from"
                    value={selectedView}
                    onValueChange={setSelectedView}
                    options={filteredTabs.map((tab) => ({ value: tab.id, label: tab.label }))}
                />
            </div>

            {/* Animated Content Switch */}
            <motion.div
                key={selectedView}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3 }}
            >
                {selectedView === "telegram" ? (
                    <TelegramMessagesGalleryView patientId={id} />
                ) : (
                    <PatientImageGalleryView patientId={id} />
                )}
            </motion.div>
        </div>
    )
}

export default ImageGallery
