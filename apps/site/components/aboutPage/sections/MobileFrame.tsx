"use client";

import React from "react";

interface MobileFrameProps {
  children: React.ReactNode;
  className?: string;
  /**
   * A picture of the app, not page content (the default): hidden from screen readers and from
   * keyboard focus (`inert`), because its 8-11 px labels and fake buttons would be read out as
   * part of the page. The text beside each mockup describes it. Pass `false` for the mockups
   * people can click through (tabs, toggles).
   */
  decorative?: boolean;
}

/**
 * Shared phone mockup frame used across all about page feature visuals.
 * Provides a consistent device bezel with fixed dimensions.
 */
export function MobileFrame({ children, className = "", decorative = true }: MobileFrameProps) {
  return (
    <div
      aria-hidden={decorative || undefined}
      inert={decorative || undefined}
      className={`w-[360px] h-[550px] mx-auto bg-background rounded-[2.5rem] border-[12px] border-muted shadow-2xl overflow-hidden flex flex-col relative ${className}`}
    >
      {children}
    </div>
  );
}
