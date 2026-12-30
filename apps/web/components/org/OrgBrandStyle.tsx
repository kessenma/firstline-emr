// apps/web/components/org/OrgBrandStyle.tsx
//
// Server components that put the organization's colours on pages (design-system plan D9,
// Phase 9). The CSS comes from validated #rrggbb values only (orgThemeCss in
// @firstline/shared/org), built once per theme version (lib/org/theme.ts).
//
// - Every page: the root layout passes the CSS to ClientLayout, which writes it into <head>
//   whenever an admin set a colour (Kyle, Q9: staff pages and the phone follow automatically).
//   No colours: no tag, greyscale.
// - OrgBrandStyle: patient page layouts, written after it in the document. Switch on: the same
//   colours. Switch off: puts Firstline's values back for that page, so patient pages behave as
//   before (they never showed colours without the switch).

import { getOrgProfile } from "@/lib/org/profile"
import { orgThemeStyles } from "@/lib/org/theme"

/** The root layout's CSS ("" = no tag). ClientLayout writes it into <head>. */
export async function staffOrgThemeCss(): Promise<string> {
  return orgThemeStyles(await getOrgProfile()).staff
}

export async function OrgBrandStyle() {
  const css = orgThemeStyles(await getOrgProfile()).patient
  if (!css) return null
  return <style data-org-brand="" dangerouslySetInnerHTML={{ __html: css }} />
}

export default OrgBrandStyle
