import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../lib/format";
import { updateApp, useAppState } from "../lib/pwa";

/** Says that the phone is offline, that information is a saved copy, or that an update waits. */
export default function AppBar() {
  const { t } = useTranslation();
  const format = useFormat();
  const client = useQueryClient();
  const { online, savedAt, update } = useAppState();

  useEffect(() => {
    if (online) void client.refetchQueries({ type: "active", predicate: (query) => query.state.status === "error" });
  }, [online, client]);

  const saved = savedAt && t("offline.saved", { time: format.dateTime(savedAt) });
  return (
    <div role="status">
      {(!online || saved) && (
        <p className="app-bar">
          {!online && t("offline.title")} {saved}
        </p>
      )}
      {update && (
        <p className="app-bar">
          {t("update.title")}{" "}
          <button type="button" className="link-button" onClick={updateApp}>
            {t("update.action")}
          </button>
        </p>
      )}
    </div>
  );
}
