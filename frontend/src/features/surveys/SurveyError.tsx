import { useTranslation } from "react-i18next";
import { Notice, useErrorText } from "../../components/ui";
import { ApiError } from "../../lib/api";

/** Refusals that only a survey knows have their own words; all others use the common ones. */
export default function SurveyError({ error }: { error: unknown }) {
  const { t } = useTranslation("survey");
  const common = useErrorText();
  const code = error instanceof ApiError ? error.code : "";
  return <Notice kind="error">{t(`refused.${code}`, { defaultValue: common(error) })}</Notice>;
}
