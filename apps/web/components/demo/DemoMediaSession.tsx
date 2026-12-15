// apps/web/components/demo/DemoMediaSession.tsx
"use client";

// Forgets the photos and voice notes a visitor tried on a demo as soon as the
// session ends in this page (signed out in another tab, session expired).
// Leaving the page itself is handled where the store is made
// (components/demo/demoMedia.ts). Renders nothing, and does nothing on an
// organization's server.

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { clearDemoMedia } from "./demoMedia";
import { useDemo } from "./useDemo";

export function DemoMediaSession() {
  const demo = useDemo();
  const { status } = useSession();

  useEffect(() => {
    if (demo && status === "unauthenticated") clearDemoMedia();
  }, [demo, status]);

  return null;
}
