// apps/web/components/patient-portal-prototype/MessagesScreen.tsx
//
// Screens 6, 7 and 8: the conversation with the care team (English, Arabic)
// and Variant B of home, which opens straight on it with pending items as chips.
"use client"

import { useState } from "react"
import Link from "next/link"
import { ClipboardList, Video } from "lucide-react"
import { CLINIC, type Lang } from "./mockData"
import { Composer, ConversationHeader, ConversationList } from "./Conversation"
import { PortalShell, PortalTabs, PROTO_BASE } from "./PortalShell"

export function MessagesScreen({ lang = "English" }: { lang?: Lang }) {
  const [sent, setSent] = useState<string[]>([])
  return (
    <PortalShell
      lang={lang}
      header={<ConversationHeader lang={lang} />}
      bottom={
        <>
          <Composer lang={lang} onSend={(text) => setSent((s) => [...s, text])} />
          <PortalTabs active="messages" lang={lang} />
        </>
      }
    >
      <ConversationList lang={lang} sent={sent} />
    </PortalShell>
  )
}

const chipClass =
  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-sm font-medium text-foreground no-underline shadow-xs hover:bg-muted"

/** Variant B: chat first. A slim bar of chips shows what is waiting. */
export function HomeBScreen() {
  const [sent, setSent] = useState<string[]>([])
  return (
    <PortalShell
      header={
        <>
          <ConversationHeader subtitle={CLINIC} />
          <div className="flex flex-wrap gap-2 px-3 pb-3" aria-label="Waiting for you">
            <span className={chipClass}>
              <Video className="h-4 w-4 text-primary" /> Video call tomorrow
            </span>
            <Link href={`${PROTO_BASE}/documents`} className={`${chipClass} text-sm`}>
              <ClipboardList className="h-4 w-4 text-primary" /> 1 form
            </Link>
          </div>
        </>
      }
      bottom={
        <>
          <Composer onSend={(text) => setSent((s) => [...s, text])} />
          <PortalTabs active="home" homeHref={`${PROTO_BASE}/home-b`} />
        </>
      }
    >
      <ConversationList sent={sent} />
    </PortalShell>
  )
}
