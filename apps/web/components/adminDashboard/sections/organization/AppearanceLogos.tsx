// apps/web/components/adminDashboard/sections/organization/AppearanceLogos.tsx
//
// Admin › Organization › Appearance: the three logo slots (Q8, design-system Phase 9). Square
// (every server had it), wide (the signed-out header shows it instead of square logo + name)
// and one for dark backgrounds (shown in the dark theme wherever the square logo shows). Same
// upload route as before, with `?variant=`.
"use client"

import { useRef } from "react"
import { AlertTriangle, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { OrgLogo, OrgWideLogo } from "@/components/org/OrgLogo"
import type { LogoSlot, useAppearanceViewModel } from "./AppearanceViewModel"

type Vm = ReturnType<typeof useAppearanceViewModel>

const SLOTS: { slot: LogoSlot; title: string; hint: string }[] = [
  {
    slot: "square",
    title: "Square logo",
    hint: "Best: a 1024 × 1024 PNG with a transparent background. PNG, JPEG or WebP, up to 5 MB, at least 256 × 256. Shown on the sign-in page, staff pages, patient pages, the iPhone app and chart exports.",
  },
  {
    slot: "wide",
    title: "Wide logo (optional)",
    hint: "Your logo with the name beside it, for headers. Best: 1200 × 300 PNG, transparent. Shown in the sign-in page header instead of the square logo and name.",
  },
  {
    slot: "dark",
    title: "Logo for dark backgrounds (optional)",
    hint: "A light version of the square logo. Shown instead of the square logo when someone uses the dark theme.",
  },
]

function Tile({ dark, children, label, wide }: { dark?: boolean; children: React.ReactNode; label: string; wide?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className={`flex items-center justify-center rounded-lg border ${wide ? "h-20 w-56 px-3" : "h-28 w-28"} ${
          dark ? "dark bg-neutral-900" : "bg-white"
        }`}
      >
        {children}
      </div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

export function AppearanceLogos({ vm }: { vm: Vm }) {
  const inputs = useRef<Partial<Record<LogoSlot, HTMLInputElement | null>>>({})
  const profile = {
    logoUrls: vm.profile?.logoUrls ?? null,
    displayName: vm.profile?.displayName || "Firstline",
    logoVariants: vm.logoVariants ?? undefined,
  }
  const has: Record<LogoSlot, boolean> = {
    square: !!profile.logoUrls,
    wide: !!profile.logoVariants?.wide,
    dark: !!profile.logoVariants?.dark,
  }

  const previews: Record<LogoSlot, React.ReactNode> = {
    square: (
      <>
        <Tile label="Light">
          <OrgLogo size={96} profile={{ ...profile, logoVariants: undefined }} markClassName="text-black" />
        </Tile>
        <Tile label="Dark" dark>
          <OrgLogo size={96} profile={profile} markClassName="text-white" />
        </Tile>
        <Tile label="Browser tab">
          <OrgLogo size={16} profile={{ ...profile, logoVariants: undefined }} markClassName="text-black" />
        </Tile>
      </>
    ),
    wide: (
      <>
        <Tile label="Light" wide>
          <OrgWideLogo
            height={32}
            profile={profile}
            fallback={<span className="text-xs text-neutral-600">Square logo and name</span>}
          />
        </Tile>
        <Tile label="Dark" wide dark>
          <OrgWideLogo
            height={32}
            profile={profile}
            fallback={<span className="text-xs text-neutral-300">Square logo and name</span>}
          />
        </Tile>
      </>
    ),
    dark: (
      <Tile label="Dark theme" dark>
        {has.dark ? (
          <OrgLogo size={96} profile={profile} markClassName="text-white" />
        ) : (
          <span className="px-2 text-center text-xs text-neutral-300">The square logo shows here</span>
        )}
      </Tile>
    ),
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Logos</CardTitle>
        <CardDescription>
          Up to three logos. Only the square one is needed; the others fall back to it.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {SLOTS.map(({ slot, title, hint }) => (
          <div key={slot} className="flex flex-col gap-3 border-b border-border pb-6 last:border-b-0 last:pb-0" data-logo-slot={slot}>
            <div>
              <p className="text-sm font-medium">{title}</p>
              <p className="text-xs text-muted-foreground">{hint}</p>
            </div>
            <div className="flex flex-wrap items-end gap-4">{previews[slot]}</div>
            {slot === "square" && vm.paddedNotice && (
              <p className="flex items-center gap-2 text-sm text-warning-text">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Your image wasn’t square, so it was padded with transparent space. Upload a square image for a closer fit.
              </p>
            )}
            {slot === "wide" && vm.wideNotice && (
              <p className="flex items-center gap-2 text-sm text-warning-text">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                This image is less than twice as wide as it is tall, so it shows quite small in a header.
              </p>
            )}
            <input
              ref={(el) => {
                inputs.current[slot] = el
              }}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              aria-label={`Upload ${title.toLowerCase()}`}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) vm.uploadLogo(file, slot)
                e.target.value = ""
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                intent={slot === "square" ? "primary" : "outline"}
                onClick={() => inputs.current[slot]?.click()}
                loading={vm.uploadingLogo === slot}
                leftIcon={<Upload />}
              >
                {has[slot] ? "Upload a new one" : "Upload"}
              </Button>
              {has[slot] && (
                <Button
                  type="button"
                  intent="outline"
                  onClick={() => vm.removeLogo(slot)}
                  loading={vm.removingLogo === slot}
                  leftIcon={<Trash2 />}
                >
                  Remove
                </Button>
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export default AppearanceLogos
