// apps/web/components/patient-portal/PortalDialog.tsx
//
// A plain dialog for portal pages (Radix, like components/ui/dialog). It renders into the body,
// outside the page's frame, so it carries the language and direction it is shown in itself;
// it has no built-in English (no "Close" label): each dialog has its own buttons.
"use client"

import type React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { LANGUAGE_TAGS, RTL_LANGUAGES, type PatientLanguage } from "@firstline/shared/org"
import { cn } from "@/lib/utils"

export function PortalDialog({
  open,
  onOpenChange,
  language,
  title,
  description,
  children,
  className,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  language: PatientLanguage
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-[1px]" />
        <DialogPrimitive.Content
          dir={RTL_LANGUAGES.includes(language) ? "rtl" : "ltr"}
          lang={LANGUAGE_TAGS[language]}
          className={cn(
            "fixed inset-x-0 bottom-0 z-[71] mx-auto flex max-h-[90dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl border border-border bg-background p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lg outline-hidden sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-2xl",
            className,
          )}
          data-portal-dialog=""
        >
          <DialogPrimitive.Title className="text-xl font-semibold leading-snug">{title}</DialogPrimitive.Title>
          {description ? (
            <DialogPrimitive.Description className="text-base text-muted-foreground">{description}</DialogPrimitive.Description>
          ) : (
            <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
          )}
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
