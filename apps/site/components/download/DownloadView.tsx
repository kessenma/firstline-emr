'use client';

// firstline.care/connect?server=… and /download (docs/features/app-invite-links-plan.md).
// With the app installed, iOS opens /connect links in the app and this page never shows.
// The organization's name and logo come from its own server (D3), never from the link.

import { useEffect, useState } from 'react';
import { Apple, Play, Smartphone } from 'lucide-react';
import {
  appSchemeConnectLink,
  inviteServerHost,
  parseInviteServer,
} from '@firstline/shared/org';
import { APP_STORE_URL, PLAY_STORE_URL } from '@/lib/appLinks';

interface OrgInfo {
  name: string;
  logoUrl: string | null;
}

/** Name and logo from the server's public profile; null when it can't be read. */
async function loadOrg(server: string, signal: AbortSignal): Promise<OrgInfo | null> {
  try {
    const res = await fetch(`${server}/api/org/profile`, { signal, credentials: 'omit' });
    if (!res.ok) return null;
    const p = await res.json();
    const name = typeof p?.displayName === 'string' && p.displayName.trim() ? p.displayName.trim() : null;
    if (!name) return null;
    const logo = p?.logoUrls?.['192'] ?? p?.logoUrls?.['180'] ?? null;
    const logoUrl =
      typeof logo === 'string' && logo
        ? logo.startsWith('/') ? `${server}${logo}` : /^https?:\/\//i.test(logo) ? logo : null
        : null;
    return { name: name.slice(0, 120), logoUrl };
  } catch {
    return null;
  }
}

function StoreButton({ href, icon, store }: { href: string | null; icon: React.ReactNode; store: string }) {
  if (href) {
    return (
      <a
        href={href}
        className="flex items-center justify-center gap-2 rounded-lg border border-border px-4 py-3 font-medium hover:bg-muted"
      >
        {icon} {store}
      </a>
    );
  }
  return (
    <div
      aria-disabled="true"
      className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-border px-4 py-3 text-muted-foreground"
    >
      {icon} {store}: coming soon
    </div>
  );
}

export function DownloadView({ rawServer }: { rawServer: string | null }) {
  const server = parseInviteServer(rawServer);
  const [org, setOrg] = useState<OrgInfo | null>(null);
  const [loading, setLoading] = useState(!!server);

  useEffect(() => {
    if (!server) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    loadOrg(server, ctrl.signal).then((o) => {
      setOrg(o);
      setLoading(false);
    });
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [server]);

  const host = server ? inviteServerHost(server) : null;
  const orgName = org?.name ?? host;
  const storesOpen = !!(APP_STORE_URL || PLAY_STORE_URL);

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center gap-6 px-4 pb-16 pt-28 text-center">
      {org?.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={org.logoUrl} alt="" width={72} height={72} className="h-[72px] w-[72px] rounded-xl object-contain" />
      ) : (
        <div className="flex h-[72px] w-[72px] items-center justify-center rounded-xl bg-muted">
          <Smartphone className="h-8 w-8 text-muted-foreground" />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">
          {server ? (loading ? 'Connecting…' : `Connect to ${orgName}`) : 'Firstline on your phone'}
        </h1>
        <p className="text-muted-foreground">
          {server
            ? 'Open the Firstline app to sign in. If you don\u2019t have it yet, install it first.'
            : 'Your organization gives you a link or an address that connects the app to it.'}
        </p>
        {rawServer && !server && (
          <p className="text-sm text-muted-foreground">This link has no valid address. Ask whoever sent it.</p>
        )}
      </div>

      <div className="flex w-full flex-col gap-3">
        {server && (
          <a
            href={appSchemeConnectLink(server)}
            className="rounded-lg bg-primary px-4 py-3 font-medium text-primary-foreground hover:bg-primary/90"
          >
            Open in the app
          </a>
        )}
        <StoreButton href={APP_STORE_URL} icon={<Apple className="h-4 w-4" />} store="App Store" />
        <StoreButton href={PLAY_STORE_URL} icon={<Play className="h-4 w-4" />} store="Google Play" />
        {!storesOpen && (
          <p className="text-sm text-muted-foreground">
            The app isn&apos;t in the stores yet. Testers get it through TestFlight.
          </p>
        )}
      </div>

      {host && (
        <div className="flex w-full flex-col gap-1 rounded-lg border border-border p-4">
          <p className="text-sm text-muted-foreground">
            Just installed the app? Tap this link again, or type this address in the app:
          </p>
          <p className="break-all font-mono text-xl font-semibold" dir="ltr">
            {host}
          </p>
        </div>
      )}
    </div>
  );
}
