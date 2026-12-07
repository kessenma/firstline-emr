// apps/web/components/org/OrgBrandStyle.tsx
//
// Server component for patient page layouts: the organization's colors as
// theme variables, when an admin switched them on (plan D11). The CSS comes
// from validated #rrggbb values only.

import { brandCss } from "@firstline/shared/org"
import { getOrgProfile } from "@/lib/org/profile"

export async function OrgBrandStyle() {
  const org = await getOrgProfile()
  if (!org.brandPatientPages) return null
  const css = brandCss(org.primaryColor, org.secondaryColor)
  if (!css) return null
  return <style data-org-brand="" dangerouslySetInnerHTML={{ __html: css }} />
}

export default OrgBrandStyle
