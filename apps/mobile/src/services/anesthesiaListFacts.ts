// apps/mobile/src/services/anesthesiaListFacts.ts
// The one request behind the anesthesia line of the phone's Theatre list and My cases: the
// facts of the running and recovering cases whose record this phone does not hold. The server
// decides whose record the person may read and leaves the others out of its answer.
//
// A read. Nothing here throws and nothing is said about a failure: without a connection, with a
// refusal or with an answer that is not the route's shape the caller gets null, and the rows
// stay as they were.
import type { ListFactsResponse } from '@firstline/shared/anesthesia';
import { apiClient } from './api';
import type { ListFactsAsk } from '../utils/anesthesia/listFacts';

export async function getListFacts(ask: ListFactsAsk): Promise<ListFactsResponse | null> {
  try {
    const res = ask.mine
      ? await apiClient.get<ListFactsResponse>(`/api/anesthesia/list-facts?mine=1&from=${ask.from}&to=${ask.to}`)
      : await apiClient.get<ListFactsResponse>(
          `/api/anesthesia/list-facts?missionId=${encodeURIComponent(ask.missionId ?? 'org')}&from=${ask.from}&to=${ask.to}`,
        );
    return res.status >= 200 && res.status < 300 && res.data ? res.data : null;
  } catch {
    return null;
  }
}
