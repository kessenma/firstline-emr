// apps/web/components/adminDashboard/sectionSearch.ts
//
// The dashboard's search box, as on the phone: a section matches on its title, its subtitle
// or its category's name, all from the shared list (@firstline/shared/admin).
import { ADMIN_CATEGORY_LABELS, type AdminSectionCategory } from "@firstline/shared/admin";

export interface SearchableSection {
  title: string;
  subtitle?: string;
  category: AdminSectionCategory;
}

/** Case-insensitive; an empty search (or only spaces) matches every section. */
export function sectionMatchesSearch(section: SearchableSection, search: string): boolean {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  const texts = [section.title, section.subtitle ?? "", ADMIN_CATEGORY_LABELS[section.category] ?? ""];
  return texts.some((text) => text.toLowerCase().includes(term));
}
