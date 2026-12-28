import type { UseQueryResult } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Notice } from "../../components/ui";

/** An address for a picture that is only in the memory of this browser. */
export function usePictureUrl(picture?: Blob) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!picture) return undefined;
    const made = URL.createObjectURL(picture);
    setUrl(made);
    return () => {
      setUrl(undefined);
      URL.revokeObjectURL(made);
    };
  }, [picture]);
  return url;
}

/** A photo that only its owner may load. */
export function PrivatePhoto({ query, alt }: { query: UseQueryResult<Blob>; alt: string }) {
  const { t } = useTranslation(["alerts", "common"]);
  const url = usePictureUrl(query.data);
  if (query.isError)
    return (
      <Notice kind="error">
        {t("report.photoFailed")}{" "}
        <button type="button" className="link-button" onClick={() => void query.refetch()}>
          {t("common:retry")}
        </button>
      </Notice>
    );
  return url ? <img className="report-photo" src={url} alt={alt} /> : <p role="status">{t("common:loading")}</p>;
}
