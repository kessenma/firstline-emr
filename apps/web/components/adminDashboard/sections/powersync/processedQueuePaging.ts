// apps/web/components/adminDashboard/sections/powersync/processedQueuePaging.ts
// Paging of the processed queue (GET /api/powersync/processed-queue): one infinite query
// whose page parameter is the offset. The query key holds only the filters, so loading the
// next page adds to the list instead of starting it again.

export const PROCESSED_PAGE_SIZE = 20;

export interface ProcessedPage<T = Record<string, unknown>> {
  items: T[];
  hasMore: boolean;
  total: number;
}

function normalise(item: Record<string, unknown>) {
  return {
    ...item,
    operation: item.operation || "update",
    source: item.source || "web",
    recordId: item.recordId || item.id,
    tableName: item.tableName || "user_profile_logs",
  };
}

export function processedQueueQuery(filterTable: string, filterOperation: string) {
  return {
    queryKey: ["processedQueue", filterTable, filterOperation] as const,
    initialPageParam: 0,
    queryFn: async ({ pageParam }: { pageParam: number }): Promise<ProcessedPage> => {
      const params = new URLSearchParams({
        limit: String(PROCESSED_PAGE_SIZE),
        offset: String(pageParam),
        ...(filterTable !== "all" && { table: filterTable }),
        ...(filterOperation !== "all" && { operation: filterOperation }),
      });
      const response = await fetch(`/api/powersync/processed-queue?${params}`);
      if (!response.ok) throw new Error("Failed to fetch processed items");
      const data = await response.json();
      const items = ((data.items || []) as Record<string, unknown>[]).map(normalise);
      return { items, hasMore: Boolean(data.hasMore), total: data.total || items.length };
    },
    /** The next offset, or undefined when the server says there is no more. */
    getNextPageParam: (lastPage: ProcessedPage, allPages: ProcessedPage[]) =>
      lastPage.hasMore ? allPages.length * PROCESSED_PAGE_SIZE : undefined,
  };
}

/** The rows of every loaded page, each id once, in page order. */
export function processedQueueItems<T extends { id: string }>(pages: ProcessedPage<T>[] | undefined): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const page of pages ?? []) {
    for (const item of page.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}
