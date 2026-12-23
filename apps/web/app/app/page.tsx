// apps/web/app/app/page.tsx
//
// "Use <organization> on your phone": the page emails and the profile link to
// (public, no sign-in). On a phone, "Open in the app" is this server's invite
// link (https://firstline.care/connect?server=…): iOS opens the app connected
// here, or firstline.care shows how to get it. On a computer it shows a QR code
// of the same link. Nothing secret is in the link: only this server's address.
// See docs/features/app-invite-links-plan.md.

import { headers } from "next/headers"
import QRCode from "qrcode"
import { getOrgProfile } from "@/lib/org/profile"
import {
  APP_STORE_URL,
  PLAY_STORE_URL,
  appInviteUrl,
  getServerBaseUrl,
  serverHostLabel,
} from "@/lib/org/serverUrl"
import { OrgLogo } from "@/components/org/OrgLogo"
import { requestI18n } from "@/lib/i18n/server"

export const dynamic = "force-dynamic"

export async function generateMetadata() {
  const org = await getOrgProfile()
  const { t } = await requestI18n()
  return { title: t("{displayName} on your phone", { displayName: org.displayName }) }
}

function StoreLink({ href, store }: { href: string | null; store: string }) {
  if (href) {
    return (
      <a href={href} className="rounded-lg border px-4 py-3 font-medium">
        Get the app ({store})
      </a>
    )
  }
  return (
    <p className="rounded-lg border border-dashed px-4 py-3 text-muted-foreground">
      {store}: coming soon
    </p>
  )
}

export default async function AppConnectPage() {
  await requestI18n() // the page's text waits for the request's language
  const org = await getOrgProfile()
  const host = serverHostLabel(getServerBaseUrl())
  const invite = appInviteUrl()
  const ua = (await headers()).get("user-agent") ?? ""
  const isPhone = /iPhone|iPad|iPod|Android/i.test(ua)
  const isAndroid = /Android/i.test(ua)
  const qr = isPhone
    ? null
    : await QRCode.toDataURL(invite, { margin: 1, width: 240, errorCorrectionLevel: "M" })

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col items-center gap-6 px-4 pb-10 pt-20 text-center">
      <OrgLogo size={72} />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{org.displayName} on your phone</h1>
        <p className="text-muted-foreground">
          Install the Firstline app, then connect it to {org.displayName}.
        </p>
      </div>

      {isPhone ? (
        <div className="flex w-full flex-col gap-3">
          <a
            href={invite}
            className="rounded-lg bg-primary px-4 py-3 font-medium text-primary-foreground"
          >
            Open in the app
          </a>
          {isAndroid ? (
            <StoreLink href={PLAY_STORE_URL} store="Google Play" />
          ) : (
            <StoreLink href={APP_STORE_URL} store="App Store" />
          )}
          <p className="text-sm text-muted-foreground">
            Without the app, &quot;Open in the app&quot; shows how to get it.
          </p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="QR code that opens the app connected to this server" width={240} height={240} className="rounded-lg bg-white p-2" />
          )}
          <p className="text-sm text-muted-foreground">
            Scan this with your phone&apos;s camera.
          </p>
        </div>
      )}

      <div className="flex w-full flex-col gap-1 rounded-lg border p-4">
        <p className="text-sm text-muted-foreground">Or type this address in the app</p>
        <p className="break-all font-mono text-xl font-semibold" dir="ltr">
          {host}
        </p>
      </div>
    </div>
  )
}
