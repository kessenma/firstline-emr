import { allSections } from "@/lib/tag-index";
import { CapabilitiesClient } from "./capabilities-client";

/** MDX: the Offline capabilities list. Every tagged section of every page, filterable. */
export async function OfflineCapabilities() {
  const rows = (await allSections()).map((s) => ({
    page: s.page,
    section: s.heading,
    url: s.url,
    tags: s.tags,
  }));
  return <CapabilitiesClient rows={rows} />;
}
