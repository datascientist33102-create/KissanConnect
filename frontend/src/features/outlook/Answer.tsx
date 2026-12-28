import { useTranslation } from "react-i18next";
import { Card } from "../../components/ui";
import type { DistrictOutlook } from "./usePublicOutlook";
import { peakOf } from "./week";
import { useWords } from "./words";
import "./outlook.css";

/** The answer for one district and crop in one plain sentence, before any map or chart. */
export default function Answer({ outlook, place }: { outlook: DistrictOutlook; place: string }) {
  const { t, i18n } = useTranslation(["forecast", "common", "alerts"]);
  const words = useWords();
  const { peak, gaps } = peakOf(outlook.pests);
  const crop = t(`common:crops.${outlook.crop}`);
  const known = !outlook.reason && !outlook.old && peak;
  let sentence = t("answer.unknown", { crop, place });
  let why = t("week.unknown");
  if (known) {
    const { item, day } = peak;
    const level = day.level!;
    // A quiet week is only quiet when every day of it is known.
    sentence = t(`answer.${level === "low" && gaps ? "partly" : level}`, { crop, place, when: words.when(day.date) });
    why = t("answer.highest", {
      pest: item.pest.name[i18n.language === "ur" ? "ur" : "en"],
      when: words.when(day.date),
      score: day.score,
      level: t(`common:levels.${level}`),
    });
  } else if (outlook.reason) why = t(`week.why.${outlook.reason}`);
  else if (outlook.old) why = t("alerts:risk.why.old");
  else if (outlook.pests[0]?.days[0]?.missing) why = t(`alerts:risk.why.${outlook.pests[0].days[0].missing}`);
  return (
    <Card className="answer" aria-live="polite">
      <h2>{sentence}</h2>
      <p>{why}</p>
      {outlook.preview && (
        <p className="source">
          <span className="preview-mark">{t("preview")}</span> {t("previewWhy")}
        </p>
      )}
    </Card>
  );
}
