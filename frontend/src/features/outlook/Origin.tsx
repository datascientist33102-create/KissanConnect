import { useTranslation } from "react-i18next";
import { Notice } from "../../components/ui";
import { useFormat } from "../../lib/format";
import type { About } from "./usePublicOutlook";

/** Stands before a chart whose data is out of date. */
export function OldData({ about }: { about: About }) {
  const { t } = useTranslation("forecast");
  const format = useFormat();
  if (!about.old || !about.updatedAt) return null;
  return <Notice kind="warning">{t("old", { time: format.dateTime(about.updatedAt) })}</Notice>;
}

/** Below every chart: preview or not, when it was updated and where it comes from. */
export function Origin({ about }: { about: About }) {
  const { t } = useTranslation("forecast");
  const format = useFormat();
  return (
    <p className="source">
      {about.preview && <span className="preview-mark">{t("preview")}</span>}{" "}
      {about.updatedAt ? t("updated", { time: format.dateTime(about.updatedAt) }) : t("neverUpdated")}{" "}
      {t("source")}{" "}
      <a href={about.source.url} target="_blank" rel="noreferrer">
        {about.source.name}
      </a>
    </p>
  );
}
