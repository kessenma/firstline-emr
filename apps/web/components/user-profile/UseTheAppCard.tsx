// apps/web/components/user-profile/UseTheAppCard.tsx
"use client"

// "Use the iPhone app" on the profile page: a QR code of this server's invite
// link, which opens the app with the address filled in (or the download page).

import { useEffect, useState } from "react"
import QRCode from "qrcode"
import { Smartphone } from "lucide-react"
import { appInviteLink } from "@firstline/shared/org"
import { useOrg } from "@/components/org/OrgProvider"
import { T } from "@firstline/shared/i18n/react"

export function UseTheAppCard() {
  const org = useOrg()
  const [origin, setOrigin] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)

  useEffect(() => {
    const o = window.location.origin
    setOrigin(o)
    QRCode.toDataURL(appInviteLink(o), { margin: 1, width: 160, errorCorrectionLevel: "M" })
      .then(setQr)
      .catch(() => setQr(null))
  }, [])

  if (!origin) return null
  const host = origin.replace(/^https?:\/\//, "")

  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4 sm:flex-row sm:items-center">
      {qr && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt="QR code to set up the iPhone app" width={160} height={160} className="self-center rounded bg-white p-1" />
      )}
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-2 font-medium">
          <Smartphone className="h-4 w-4" /> Use the iPhone app
        </p>
        <p className="text-sm text-muted-foreground">
          Scan the code with your phone&apos;s camera. It opens the app connected to {org.displayName}.
        </p>
        <p className="text-sm text-muted-foreground">
          <T>Or type <span className="font-mono font-medium text-foreground" dir="ltr">{host}</span> in the app.{" "}
          <a href="/app" className="text-primary hover:underline">Open the setup page</a></T>
        </p>
      </div>
    </div>
  )
}

export default UseTheAppCard
