// apps/web/components/modules/ModuleGate.tsx
"use client";
//
// Draws its children only while a module is on (useModule). For an entry point that is a whole
// element (a settings row, a hook that has to live in its own component); a list of links asks
// useModule directly.

import type { ReactNode } from "react";
import type { ModuleKey } from "@firstline/shared/modules";
import { useModule } from "./useModule";

export interface ModuleGateProps {
  module: ModuleKey;
  children: ReactNode;
  /** Drawn instead while the module is off. Nothing by default. */
  fallback?: ReactNode;
}

export function ModuleGate({ module, children, fallback = null }: ModuleGateProps) {
  return <>{useModule(module) ? children : fallback}</>;
}

export default ModuleGate;
