// apps/web/components/ui/page-header.tsx
//
// The top of a page and of a section (design-system plan Phase 3, W8-W10). PageHeader renders
// the page's only h1 on the pageTitle role; SectionHeader an h2 on sectionTitle. Both keep a
// heading closer to its own description than to what sits above (proximity, W10): the gap
// between title and description is 4 px; space above is the parent's job.
import * as React from "react"
import { cn } from "@/lib/utils"
import { Heading, Text, type HeadingLevel, type TextRole } from "@/components/ui/text"

interface HeaderProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: React.ReactNode
  /** One sentence under the title, muted, capped at a readable measure. */
  description?: React.ReactNode
  /** Icon before the title (decorative; give it `aria-hidden`). */
  icon?: React.ReactNode
  /** Buttons or filters on the right; they wrap under the title on narrow screens. */
  actions?: React.ReactNode
}

function HeaderLayout({
  heading,
  description,
  icon,
  actions,
  className,
  ...props
}: Omit<HeaderProps, "title"> & { heading: React.ReactNode }) {
  return (
    <header
      className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-3", className)}
      {...props}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2">
          {icon}
          {heading}
        </div>
        {description && (
          <Text role="body" tone="muted" className="max-w-prose">
            {description}
          </Text>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/** The page title: the only h1 on the page. */
export function PageHeader({ title, ...props }: HeaderProps) {
  return <HeaderLayout heading={<Heading level={1}>{title}</Heading>} {...props} />
}

export interface SectionHeaderProps extends HeaderProps {
  /** Outline level. Default 2. */
  level?: HeadingLevel
  /** Type role. Default `sectionTitle`. */
  role?: TextRole
  /** A count after the title, e.g. "(3)". */
  count?: number
}

/** A section title (h2 by default) with an optional count, description and actions. */
export function SectionHeader({ title, level = 2, role = "sectionTitle", count, ...props }: SectionHeaderProps) {
  return (
    <HeaderLayout
      heading={
        <Heading level={level} role={role}>
          {title}
          {count !== undefined && (
            <Text as="span" role="body" tone="muted" className="ml-2 tabular-nums">{`(${count})`}</Text>
          )}
        </Heading>
      }
      {...props}
    />
  )
}
