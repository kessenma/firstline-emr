// apps/web/components/adminDashboard/sections/new-signups/selectAll.ts
// The Select All button of new signups (the phone's words: "Select All (5)" / "Deselect All (5)").

/** True when every loaded signup is ticked (and there is at least one). */
export function allSelected(selectedIds: readonly string[], loadedIds: readonly string[]): boolean {
  if (loadedIds.length === 0) return false;
  const ticked = new Set(selectedIds);
  return loadedIds.every((id) => ticked.has(id));
}

/** Ticks every loaded signup, or clears the ticks when all are ticked already. */
export function toggleAll(selectedIds: readonly string[], loadedIds: readonly string[]): string[] {
  return allSelected(selectedIds, loadedIds) ? [] : [...loadedIds];
}

export function selectAllLabel(isAllSelected: boolean, count: number): string {
  return `${isAllSelected ? "Deselect All" : "Select All"} (${count})`;
}
