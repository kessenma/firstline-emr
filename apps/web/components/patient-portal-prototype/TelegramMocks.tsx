// apps/web/components/patient-portal-prototype/TelegramMocks.tsx
//
// Screens 3 and 4: HTML mocks of the patient's Telegram chat with the clinic's
// bot, styled like Telegram so readers recognize it. Telegram's own colors are
// used on purpose here (this imitates another app, not a Firstline page).
"use client"

import type React from "react"
import { useState } from "react"
import { ArrowLeft, Check, CheckCheck, ExternalLink, Mic, MoreVertical, Paperclip, Smile } from "lucide-react"
import { CLINIC, SIGN_IN_NUMBER } from "./mockData"
import { PortalShell, PROTO_BASE } from "./PortalShell"

const TG = {
  header: "#ffffff",
  name: "#000000",
  sub: "#8a8a8f",
  incoming: "#ffffff",
  outgoing: "#effdde",
  time: "#8a9aa9",
  timeOut: "#5fb35a",
  button: "rgba(64, 99, 56, 0.45)",
  link: "#3390ec",
}

function TelegramFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <PortalShell>
      <div className="flex grow flex-col">
        <div className="mx-4 my-3 rounded-md border border-dashed border-muted-foreground/50 px-3 py-2 text-center text-muted-foreground">
          <p className="text-sm font-semibold">Mock of the Telegram chat</p>
          <p className="text-xs">{title}</p>
        </div>
        <div className="flex grow flex-col overflow-hidden border-y border-border sm:mx-4 sm:mb-4 sm:rounded-xl sm:border">
          {/* Chat header */}
          <div className="flex items-center gap-3 px-3 py-2 shadow-sm" style={{ background: TG.header }}>
            <ArrowLeft className="h-5 w-5" style={{ color: TG.sub }} />
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
              style={{ background: "linear-gradient(135deg, #72d5fd, #2a9ef1)" }}
            >
              FD
            </span>
            <div className="min-w-0 grow">
              <p className="truncate text-[15px] font-semibold" style={{ color: TG.name }}>
                {CLINIC}
              </p>
              <p className="text-[13px]" style={{ color: TG.sub }}>
                bot
              </p>
            </div>
            <MoreVertical className="h-5 w-5" style={{ color: TG.sub }} />
          </div>
          {/* Chat body */}
          <div
            className="flex min-h-[520px] grow flex-col justify-end gap-2 px-3 py-4"
            style={{
              backgroundColor: "#b9d39a",
              backgroundImage:
                "radial-gradient(rgba(255,255,255,0.18) 1.5px, transparent 1.5px), linear-gradient(160deg, #d6e6b1 0%, #b7d59c 45%, #8fbf8e 100%)",
              backgroundSize: "22px 22px, 100% 100%",
            }}
          >
            {children}
          </div>
          {/* Input bar */}
          <div className="flex items-center gap-3 px-3 py-2.5" style={{ background: TG.header }}>
            <Smile className="h-6 w-6" style={{ color: TG.sub }} />
            <span className="grow text-[15px]" style={{ color: TG.sub }}>
              Message
            </span>
            <Paperclip className="h-6 w-6" style={{ color: TG.sub }} />
            <Mic className="h-6 w-6" style={{ color: TG.sub }} />
          </div>
        </div>
      </div>
    </PortalShell>
  )
}

function DayChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="my-1 self-center rounded-full px-2.5 py-0.5 text-[13px] font-medium text-white" style={{ background: "rgba(64, 99, 56, 0.4)" }}>
      {children}
    </span>
  )
}

function Bubble({ out, time, children }: { out?: boolean; time: string; children: React.ReactNode }) {
  return (
    <div
      className={`relative max-w-[85%] px-3 pb-1.5 pt-2 text-[15px] leading-snug text-black shadow-[0_1px_1px_rgba(0,0,0,0.12)] ${
        out ? "self-end rounded-2xl rounded-br-sm" : "self-start rounded-2xl rounded-bl-sm"
      }`}
      style={{ background: out ? TG.outgoing : TG.incoming }}
    >
      <div>{children}</div>
      <div className="mt-0.5 flex items-center justify-end gap-1 text-[12px]" style={{ color: out ? TG.timeOut : TG.time }}>
        {time}
        {out && <CheckCheck className="h-3.5 w-3.5" />}
      </div>
    </div>
  )
}

function InlineButtons({ children }: { children: React.ReactNode }) {
  return <div className="-mt-1 flex max-w-[85%] gap-1 self-start" style={{ width: "85%" }}>{children}</div>
}

function InlineButton({ onClick, href, children }: { onClick?: () => void; href?: string; children: React.ReactNode }) {
  const cls = "flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg text-[15px] font-medium text-white no-underline"
  if (href) {
    return (
      <a href={href} className={cls} style={{ background: TG.button }}>
        {children}
      </a>
    )
  }
  return (
    <button type="button" onClick={onClick} className={cls} style={{ background: TG.button }}>
      {children}
    </button>
  )
}

export function TelegramApproveMock() {
  const [answer, setAnswer] = useState<"yes" | "no" | null>(null)
  return (
    <TelegramFrame title="signing in on a new device">
      <DayChip>Today</DayChip>
      <Bubble out time="10:01">/start</Bubble>
      {answer === null ? (
        <>
          <Bubble time="10:01">
            <p className="font-semibold">Sign in on a new device?</p>
            <p className="mt-1">
              Is this the number on the screen: <span className="whitespace-nowrap font-mono font-semibold">{SIGN_IN_NUMBER}</span>?
            </p>
          </Bubble>
          <InlineButtons>
            <InlineButton onClick={() => setAnswer("yes")}>
              <Check className="h-4 w-4" /> Yes, it’s me
            </InlineButton>
            <InlineButton onClick={() => setAnswer("no")}>No</InlineButton>
          </InlineButtons>
        </>
      ) : (
        <Bubble time="10:02">
          {answer === "yes" ? (
            <p>
              Done. The other device is signed in now.{" "}
              <a href={`${PROTO_BASE}/signin/other-device`} className="text-[15px]" style={{ color: TG.link }}>
                Back to the other screen
              </a>
            </p>
          ) : (
            <p>OK. Nobody was signed in. You can close this.</p>
          )}
        </Bubble>
      )}
    </TelegramFrame>
  )
}

export function TelegramNoticeMock() {
  return (
    <TelegramFrame title="the doorbell message">
      <DayChip>Yesterday</DayChip>
      <Bubble time="09:12">New message from {CLINIC}. Open the portal to read it.</Bubble>
      <InlineButtons>
        <InlineButton href={`${PROTO_BASE}/signin/from-telegram`}>
          Open portal <ExternalLink className="h-4 w-4" />
        </InlineButton>
      </InlineButtons>
      <DayChip>Today</DayChip>
      <Bubble time="08:05">New message from {CLINIC}. Open the portal to read it.</Bubble>
      <InlineButtons>
        <InlineButton href={`${PROTO_BASE}/signin/from-telegram`}>
          Open portal <ExternalLink className="h-4 w-4" />
        </InlineButton>
      </InlineButtons>
      <p className="mt-3 self-center rounded-md bg-white/80 px-3 py-1.5 text-center text-xs text-neutral-700">
        No names, no message text, no photos. Only that something is new.
      </p>
    </TelegramFrame>
  )
}
