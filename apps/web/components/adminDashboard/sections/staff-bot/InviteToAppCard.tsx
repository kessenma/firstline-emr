"use client";
// apps/web/components/adminDashboard/sections/staff-bot/InviteToAppCard.tsx
// "Invite to the app": this server's invite link, to copy and send (for example
// in Telegram), and a QR code to show or print. The link opens the Firstline app
// connected here, or firstline.care's download page when the app isn't
// installed (docs/features/app-invite-links-plan.md). Works with or without the bot.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, Smartphone } from "lucide-react";
import { appInviteLink, appInviteMessage } from "@firstline/shared/org";
import { Button, buttonVariants } from "@/components/ui/button";

export function InviteToAppCard({ orgName }: { orgName: string }) {
  const [origin, setOrigin] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState<"link" | "message" | null>(null);

  useEffect(() => {
    const o = window.location.origin;
    setOrigin(o);
    QRCode.toDataURL(appInviteLink(o), { margin: 2, width: 512, errorCorrectionLevel: "M" })
      .then(setQr)
      .catch(() => setQr(null));
  }, []);

  if (!origin) return null;
  const link = appInviteLink(origin);

  const copy = async (what: "link" | "message") => {
    try {
      await navigator.clipboard.writeText(what === "link" ? link : appInviteMessage(orgName, origin));
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-lg border p-4 sm:flex-row sm:items-start">
      {qr && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={qr}
          alt="QR code that opens the Firstline app connected to this server"
          width={144}
          height={144}
          className="self-center rounded bg-white p-1 sm:self-start"
        />
      )}
      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <Smartphone className="h-4 w-4" /> Invite to the app
        </h3>
        <p className="text-sm text-muted-foreground">
          Send this link to someone, for example in Telegram, or let them scan the code. It opens
          the Firstline app connected to {orgName}. Without the app, it shows how to get it.
        </p>
        <p className="break-all rounded-md bg-muted px-2 py-1 font-mono text-xs" dir="ltr">
          {link}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => copy("link")}>
            {copied === "link" ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}
            {copied === "link" ? "Copied" : "Copy link"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => copy("message")}>
            {copied === "message" ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}
            {copied === "message" ? "Copied" : "Copy message"}
          </Button>
          {qr && (
            // A plain link styled as a button: this Button's asChild can't take a link.
            <a
              href={qr}
              download="firstline-app-invite-qr.png"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Download className="mr-1 h-4 w-4" /> Download QR code
            </a>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          The link only carries this server&apos;s address. It doesn&apos;t sign anyone in.
        </p>
      </div>
    </section>
  );
}
