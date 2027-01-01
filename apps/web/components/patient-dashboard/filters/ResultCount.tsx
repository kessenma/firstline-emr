"use client";

import { plural } from "@firstline/shared/i18n";

interface Props {
  filteredCount: number;
  totalCount: number;
  hasActiveFilters: boolean;
}

export function ResultCount({ filteredCount, totalCount, hasActiveFilters }: Props) {
  if (totalCount === 0) return null;

  return (
    <div className="text-sm text-muted-foreground px-4 py-1">
      {filteredCount === totalCount
        ? plural(totalCount, { one: "# patient", other: "# patients" })
        : plural(totalCount, { one: "Showing {shown} of # patient", other: "Showing {shown} of # patients" }, { shown: filteredCount })}
      {filteredCount === 0 && hasActiveFilters && (
        <span className="ml-2 text-destructive">
          No matches — try removing a filter.
        </span>
      )}
    </div>
  );
}
