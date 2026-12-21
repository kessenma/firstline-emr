// apps/web/components/patient-portal-prototype/PrototypeIndex.tsx
//
// /portal-prototype: links to every screen, grouped by who sees it.
"use client"

import Link from "next/link"
import { ChevronRight, MessageCircle, Stethoscope, UserRound } from "lucide-react"
import { Card } from "@/components/ui/card"
import { PortalShell, PROTO_BASE } from "./PortalShell"
import { SCREENS, type PrototypeScreen } from "./screens"

const GROUPS: { side: PrototypeScreen["side"]; title: string; icon: typeof UserRound }[] = [
  { side: "patient", title: "Patient", icon: UserRound },
  { side: "telegram", title: "Telegram (mocks of the bot chat)", icon: MessageCircle },
  { side: "staff", title: "Staff", icon: Stethoscope },
]

export function PrototypeIndex() {
  return (
    <PortalShell>
      <div className="flex flex-col gap-6 px-4 py-6">
        <div>
          <h1 className="text-2xl font-semibold">Patient portal prototype</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Patients of a mission switched to “portal” read and write messages here, on the clinic’s own server.
            Telegram only signs them in and tells them something is new.
          </p>
        </div>
        {GROUPS.map((g) => {
          const Icon = g.icon
          return (
            <section key={g.side}>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                <Icon className="h-4 w-4" /> {g.title}
              </h2>
              <Card className="border border-border">
                <ul className="divide-y divide-border">
                  {SCREENS.filter((s) => s.side === g.side).map((s) => (
                    <li key={s.path}>
                      <Link
                        href={`${PROTO_BASE}/${s.path}`}
                        className="flex items-center gap-3 px-4 py-3 text-base text-foreground no-underline hover:bg-muted/60"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">
                          {s.n}
                        </span>
                        <span className="min-w-0 grow">
                          <span className="block font-medium">{s.title}</span>
                          <span className="block text-sm text-muted-foreground">{s.note}</span>
                        </span>
                        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )
        })}
      </div>
    </PortalShell>
  )
}
