// apps/web/components/telegram-patient/aboutPage/AnimatedLogo.tsx
"use client"

import { motion } from "framer-motion"
import { OrgLogo } from "@/components/org/OrgLogo"
import { useOrg } from "@/components/org/OrgProvider"

export default function AnimatedLogo() {
    const org = useOrg()
    return (
        <motion.div
            className="w-48 relative"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            whileHover={{ scale: 1.05 }}
        >
            <motion.div
                className="absolute inset-0 rounded-xl"
                style={{
                    backdropFilter: "blur(8px)",
                    WebkitBackdropFilter: "blur(8px)",
                }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.3, duration: 1 }}
            />
            <motion.div
                className="relative"
                whileHover={{
                    filter: "drop-shadow(0 0 8px hsl(var(--primary) / 0.3))",
                }}
                transition={{ duration: 0.3 }}
            >
                <div className="relative z-10 mt-16 mb-12 flex flex-col items-center gap-3">
                    <OrgLogo size={96} />
                    {org.name && (
                        <span className="text-center text-lg font-semibold text-primary">
                            <bdi>{org.name}</bdi>
                        </span>
                    )}
                </div>
            </motion.div>
        </motion.div>
    )
}
