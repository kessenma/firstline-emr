// apps/web/components/patient-chart/clinical-lists/listItemsApi.ts
// Browser-side calls to /api/patient/{id}/list-items. Shapes come from the shared contract
// (`@firstline/shared/clinical` → api.ts), so web and phone can't drift.
import type {
  ListItemInput,
  ListItemKind,
  ListItemResponse,
  ListItemRow,
  ListItemsResponse,
  UpdateListItemRequest,
} from "@firstline/shared/clinical";

export class ListItemsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ListItemsApiError";
  }
}

async function readError(res: Response, fallback: string): Promise<ListItemsApiError> {
  let message = fallback;
  try {
    const body = await res.json();
    const details = Array.isArray(body?.details) ? body.details : Array.isArray(body?.errors) ? body.errors : [];
    if (details.length) message = details.join("; ");
    else if (typeof body?.error === "string") message = body.error;
  } catch {
    // Body wasn't JSON; keep the fallback.
  }
  return new ListItemsApiError(message, res.status);
}

const base = (patientId: string) => `/api/patient/${encodeURIComponent(patientId)}/list-items`;

/** Rows for one kind, or every kind when `kind` is left out. `all` includes entered_in_error rows. */
export async function fetchListItems(
  patientId: string,
  kind?: ListItemKind,
  opts: { all?: boolean } = {},
): Promise<ListItemRow[]> {
  const params = new URLSearchParams();
  if (kind) params.set("kind", kind);
  if (opts.all) params.set("all", "1");
  const qs = params.toString();
  const res = await fetch(`${base(patientId)}${qs ? `?${qs}` : ""}`, { credentials: "include" });
  if (!res.ok) throw await readError(res, "Couldn't load the patient's lists");
  const data: ListItemsResponse = await res.json();
  return Array.isArray(data?.items) ? data.items : [];
}

/** Every kind's rows in one request. */
export async function fetchAllListItems(
  patientId: string,
  opts: { all?: boolean } = {},
): Promise<ListItemRow[]> {
  return fetchListItems(patientId, undefined, opts);
}

export async function createListItems(
  patientId: string,
  items: ListItemInput[],
): Promise<ListItemRow[]> {
  const res = await fetch(base(patientId), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) throw await readError(res, "Couldn't save the entry");
  const data: ListItemsResponse = await res.json();
  return Array.isArray(data?.items) ? data.items : [];
}

export async function updateListItem(
  patientId: string,
  itemId: string,
  patch: UpdateListItemRequest,
): Promise<ListItemRow> {
  const res = await fetch(`${base(patientId)}/${encodeURIComponent(itemId)}`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw await readError(res, "Couldn't update the entry");
  const data: ListItemResponse = await res.json();
  return data.item;
}

/** Marks the row entered_in_error; the server never hard-deletes. */
export async function removeListItem(patientId: string, itemId: string): Promise<ListItemRow> {
  const res = await fetch(`${base(patientId)}/${encodeURIComponent(itemId)}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) throw await readError(res, "Couldn't remove the entry");
  const data: ListItemResponse = await res.json();
  return data.item;
}
