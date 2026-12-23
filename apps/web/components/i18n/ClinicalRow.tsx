// apps/web/components/i18n/ClinicalRow.tsx
//
// A row of fields that together are one clinical value: systolic / diastolic mmHg, a number
// with its unit menu, feet and inches, a country code with its phone number. The parts keep
// their left-to-right order in every language (docs/features/languages, contract.md → Values
// that never change with the language), and Radix parts inside follow the row, not the page.
//
// For a value that is text, use `<Clinical>` from `@firstline/shared/i18n/react` instead.
"use client";

import type { HTMLAttributes, ReactNode } from "react";
import { DirectionProvider } from "@radix-ui/react-direction";

export function ClinicalRow({
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, "dir"> & { children?: ReactNode }) {
  return (
    <div {...rest} dir="ltr">
      <DirectionProvider dir="ltr">{children}</DirectionProvider>
    </div>
  );
}

export default ClinicalRow;
