import { useTranslation } from "react-i18next";
import { Button, ErrorNotice } from "../../components/ui";
import { usePush } from "./usePush";

/** Turns notifications on this phone on or off. Hidden while the server has no key for them. */
export default function PushSwitch() {
  const { t } = useTranslation("alerts");
  const { state, change } = usePush();
  if (!state || state === "unavailable") return null;
  const usable = state === "on" || state === "off";
  return (
    <div className="push-switch">
      <p>{t(`push.${state}`)}</p>
      {usable && (
        <Button look="soft" busy={change.isPending} onClick={() => change.mutate(state === "off")}>
          {t(state === "on" ? "push.stop" : "push.start")}
        </Button>
      )}
      {change.isError && <ErrorNotice error={change.error} />}
    </div>
  );
}
