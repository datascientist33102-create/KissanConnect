import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import type { WeakAreasFacts } from "./useSurveys";

/** Which parts are clearly less green, or that this is not known. The cause is never known. */
export default function WeakAreas({ facts }: { facts: WeakAreasFacts }) {
  const { t } = useTranslation("survey");
  const format = useFormat();
  const { p10, p90 } = facts.spread;
  return (
    <section aria-labelledby="weak-title">
      <h2 id="weak-title">{t("weak.title")}</h2>
      {!facts.available && <p>{t(facts.reason === "too_few_dots" ? "weak.tooSmall" : "weak.noMap")}</p>}
      {facts.available && facts.areas.length === 0 && <p>{t("weak.none")}</p>}
      {facts.available && facts.areas.length > 0 && (
        <>
          <ul>
            {facts.areas.map(({ direction, sharePercent, ndvi, belowMiddle }) => (
              <li key={`${direction}-${sharePercent}-${ndvi}`}>
                {t("weak.area", {
                  place: t(`weak.direction.${direction}`),
                  share: format.number(sharePercent),
                  value: format.number(ndvi, 2),
                  below: format.number(belowMiddle, 2),
                  middle: format.number(facts.middle, 2),
                })}
              </li>
            ))}
          </ul>
          <p>{t("weak.look")}</p>
        </>
      )}
      <p>
        {p10 === null || p90 === null
          ? t("weak.noSpread")
          : t("weak.spread", { low: format.number(p10, 2), high: format.number(p90, 2) })}
      </p>
    </section>
  );
}
