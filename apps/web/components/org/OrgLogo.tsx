// apps/web/components/org/OrgLogo.tsx
"use client"

// The organization's logo, or the Firstline mark when there is none.
// Plain <img>: the logo route is same-origin and already sized and cached.
// With a logo for dark backgrounds (Q8, design-system Phase 9) the dark theme shows that one.

import type { ReactNode } from "react"
import type { PublicOrgProfile } from "@firstline/shared/org"
import { FirstlineMark } from "@/components/icons/FirstlineMark"
import { cn } from "@/lib/utils"
import { useOrg } from "./OrgProvider"

type LogoProfile = Pick<PublicOrgProfile, "logoUrls" | "displayName"> & Pick<Partial<PublicOrgProfile>, "logoVariants">

type Props = {
  /** Rendered size in CSS pixels (square). */
  size: number
  className?: string
  /** Override the profile (admin preview). */
  profile?: LogoProfile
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
  const p: LogoProfile = profile ?? org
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
  const dark = p.logoVariants?.dark
  if (dark) {
    return (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={pickSource(p.logoUrls, size)}
          width={size}
          height={size}
          alt={p.displayName}
          className={cn("object-contain dark:hidden", className)}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={pickSource(dark, size)}
          width={size}
          height={size}
          alt={p.displayName}
          className={cn("hidden object-contain dark:block", className)}
        />
      </>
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

/**
 * The wide logo (Q8) at a fixed height, for bars and headers; `fallback` (usually the square
 * logo and the name) when the organization has none.
 */
export function OrgWideLogo({
  height,
  className,
  profile,
  fallback,
}: {
  height: number
  className?: string
  profile?: Pick<Partial<PublicOrgProfile>, "logoVariants" | "displayName">
  fallback: ReactNode
}) {
  const org = useOrg()
  const p = profile ?? org
  const wide = p.logoVariants?.wide
  if (!wide) return <>{fallback}</>
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={wide}
      height={height}
      alt={p.displayName ?? ""}
      style={{ height, width: "auto", maxWidth: height * 6 }}
      className={cn("object-contain", className)}
    />
  )
}

export default OrgLogo
