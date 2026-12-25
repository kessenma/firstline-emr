// apps/web/lib/push/checklist.ts
// iPhone push, as the admin setup checklist and the server checks see it.
import { pushGatewayConfig } from "./config";

export interface PushChecklistFacts {
  enabled: boolean;
  registered: boolean;
  /** The last stored check with the gateway passed. */
  checkOk: boolean;
}

/** Never throws: no database answer reads as "off". */
export async function pushChecklistFacts(): Promise<PushChecklistFacts> {
  try {
    const config = await pushGatewayConfig();
    const { readPushSettingsRow } = await import("./settings");
    const row = await readPushSettingsRow();
    return { enabled: config.enabled, registered: !!config.key, checkOk: !!row?.lastCheckOk };
  } catch {
    return { enabled: false, registered: false, checkOk: false };
  }
}
