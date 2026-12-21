// apps/web/app/portal-prototype/page.tsx
import type { Metadata } from "next"
import { PrototypeIndex } from "@/components/patient-portal-prototype/PrototypeIndex"

export const metadata: Metadata = { title: "Prototype: all screens" }

export default function Page() {
  return <PrototypeIndex />
}
