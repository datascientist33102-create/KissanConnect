import { useTranslation } from "react-i18next";
import { Button, Card, ErrorNotice } from "../../components/ui";
import { usePush } from "./usePush";
import "./alerts.css";

/** Turns notifications on this phone on or off. Hidden while the server has no key for them. */
export default function PushSwitch() {
  const { t } = useTranslation("alerts");
  const { state, change } = usePush();
  if (!state || state === "unavailable") return null;
  const usable = state === "on" || state === "off";
  return (
    <Card className="push-switch">
      <p>{t(`push.${state}`)}</p>
      {usable && (
        <Button look={state === "on" ? "soft" : "primary"} busy={change.isPending} onClick={() => change.mutate(state === "off")}>
          {t(state === "on" ? "push.stop" : "push.start")}
        </Button>
      )}
      {change.isError && <ErrorNotice error={change.error} />}
    </Card>
  );
}
