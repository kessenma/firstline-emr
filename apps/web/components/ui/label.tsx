"use client"

import * as React from "react"
import * as LabelPrimitive from "@radix-ui/react-label"
import { cva, type VariantProps } from "class-variance-authority"

import { cn as mergeCn } from "@/lib/utils";

// label role (14/20, 500). Was text-sm leading-none (14/14). The explicit font-medium keeps
// the weight when a caller's className swaps the size.
const labelVariants = cva(
  "text-label font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
)

const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> &
    VariantProps<typeof labelVariants>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    // mergeCn: a size or weight in className replaces the role's (instead of both staying).
    className={mergeCn(labelVariants(), className || '')}
    {...props}
  />
))
Label.displayName = LabelPrimitive.Root.displayName

export { Label }
