import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { Notice, Skeleton } from "../../components/ui";
import { apiPicture } from "../../lib/api";

/**
 * The photo of one report. It is private, so it is fetched with the sign-in token. A new photo of
 * the farmer has the same address, so `version` must change with it.
 */
export default function ReportPhoto({ id, version }: { id: string; version: string }) {
  const { t } = useTranslation(["expert", "common"]);
  const { user } = useAuth();
  const [url, setUrl] = useState<string>();
  const photo = useQuery({
    queryKey: ["expert-photo", id, version],
    staleTime: 0,
    gcTime: 0, // kept only while the report is open
    queryFn: async () => apiPicture(`/api/v1/pest/reports/${id}/photo`, await user?.getIdToken()),
  });
  useEffect(() => {
    if (!photo.data) return undefined;
    const made = URL.createObjectURL(photo.data);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [photo.data]);
  if (photo.isError)
    return (
      <Notice kind="error">
        {t("reports.photoFailed")}{" "}
        <button type="button" className="link-button" onClick={() => void photo.refetch()}>
          {t("common:retry")}
        </button>
      </Notice>
    );
  return url ? <img src={url} alt={t("reports.photo")} /> : <Skeleton lines={3} />;
}
