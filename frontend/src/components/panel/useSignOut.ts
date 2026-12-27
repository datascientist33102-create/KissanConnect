import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useSignedApi } from "../../app/useSignedApi";

/** Signs out and removes everything personal from this phone. The route guard then opens the home page. */
export function useSignOut() {
  const call = useSignedApi();
  const client = useQueryClient();
  return useCallback(async () => {
    const { stopPush } = await import("../../features/alerts/usePush");
    await stopPush(call).catch(() => undefined);
    const { leave } = await import("../../lib/firebase");
    await leave();
    client.clear();
    sessionStorage.clear();
  }, [call, client]);
}
