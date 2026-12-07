// apps/web/components/org/OrgLogo.tsx
"use client"

// The organization's logo, or the Firstline mark when there is none.
// Plain <img>: the logo route is same-origin and already sized and cached.

import type { PublicOrgProfile } from "@firstline/shared/org"
import { FirstlineMark } from "@/components/icons/FirstlineMark"
import { cn } from "@/lib/utils"
import { useOrg } from "./OrgProvider"

type Props = {
  /** Rendered size in CSS pixels (square). */
  size: number
  className?: string
  /** Override the profile (admin preview). */
  profile?: Pick<PublicOrgProfile, "logoUrls" | "displayName">
  /** Tailwind text color for the Firstline mark fallback. */
  markClassName?: string
}

function pickSource(urls: NonNullable<PublicOrgProfile["logoUrls"]>, size: number): string {
  // Enough pixels for 2x screens.
  const want = size * 2
  if (want <= 64) return urls["64"]
  if (want <= 192) return urls["192"]
  return urls["512"]
}

export function OrgLogo({ size, className, profile, markClassName }: Props) {
  const org = useOrg()
  const p = profile ?? org
  if (!p.logoUrls) {
    return (
      <FirstlineMark
        width={size}
        height={size}
        aria-label={p.displayName}
        className={cn("text-foreground", markClassName, className)}
      />
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={pickSource(p.logoUrls, size)}
      width={size}
      height={size}
      alt={p.displayName}
      className={cn("object-contain", className)}
    />
  )
}

export default OrgLogo
