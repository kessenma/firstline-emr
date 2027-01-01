// apps/web/components/adminDashboard/sections/useConfirmAction.ts
// One confirm dialog per section view: ask(request) opens it, the dialog's buttons answer.
// Draw it with <ConfirmActionDialog confirm={...} />.
"use client";

import { useMemo, useRef, useState } from "react";
import { confirmControls, type ConfirmControls, type ConfirmRequest } from "./confirmAction";

export function useConfirmAction(): ConfirmControls {
  const holder = useRef<ConfirmRequest | null>(null);
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const controls = useMemo(() => confirmControls(holder, setRequest), []);
  return { ...controls, request };
}
