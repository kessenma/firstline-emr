// apps/web/components/adminDashboard/sections/data-exchange/usePageVisible.ts
// True while the browser tab is in front. The Data exchange section steps runs only then (D7),
// and the automatic sending card ticks for a silent telegram-bots container only then (AD3).
"use client";

import { useEffect, useState } from "react";

export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() =>
    typeof document === "undefined" ? true : document.visibilityState !== "hidden",
  );
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
}
