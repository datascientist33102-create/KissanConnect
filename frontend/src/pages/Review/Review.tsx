import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { useMe } from "../../app/useMe";
import { useSignedApi } from "../../app/useSignedApi";
import { Button, Card, ErrorNotice, Field, Notice, PageShell, Skeleton } from "../../components/ui";
import { useLanguage, type Pest } from "../../features/pests/usePests";
import { apiPicture } from "../../lib/api";
import { useDistricts } from "../../lib/district";
import { useFormat } from "../../lib/format";
import NotFound from "../NotFound/NotFound";
import "./Review.css";

type Row = {
  id: number;
  districtName: string;
  districtId: string | null;
  values: Record<string, number>;
};
type Official = {
  id: number;
  sourceUrl: string;
  crop: string;
  weekStart: string;
  weekEnd: string;
  problems: string[];
  rows: Row[];
};
type Farmer = {
  id: string;
  crop: string;
  symptoms: string;
  hasPhoto: boolean;
  createdAt: string;
  districtId: string;
};
type Queue = { official: Official[]; farmers: Farmer[]; pests: Pest[] };
type Decision = { path: string; body: Record<string, unknown> };

const COLUMNS = ["spots", "aphid_above_etl_pct", "aphid_below_etl_pct", "brown_rust_pct", "yellow_rust_pct"];

function useDecide() {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body }: Decision) => call(`/v1/admin/${path}/review`, { method: "POST", body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["review"] }),
  });
}

function OfficialReview({ report }: { report: Official }) {
  const { t } = useTranslation(["review", "common"]);
  const format = useFormat();
  const { list, nameOf } = useDistricts();
  const decide = useDecide();
  const [districts, setDistricts] = useState<Record<number, string>>({});
  const path = `official-reports/${report.id}`;
  return (
    <Card className="form">
      <h3>
        {t(`common:crops.${report.crop}`)}: {format.date(report.weekStart)} – {format.date(report.weekEnd)}
      </h3>
      {report.sourceUrl.startsWith("https://") && (
        <a href={report.sourceUrl} target="_blank" rel="noreferrer">
          {t("source")}
        </a>
      )}
      {report.problems.length > 0 && (
        <Notice kind="warning">
          <ul lang="en" dir="ltr">
            {report.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </Notice>
      )}
      <div className="table-scroll review-rows" tabIndex={0} role="region" aria-label={t("rows")}>
        <table>
          <thead>
            <tr>
              <th scope="col">{t("district")}</th>
              {COLUMNS.map((column) => (
                <th key={column} scope="col">
                  {t(`column.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <tr key={row.id}>
                <th scope="row">
                  {row.districtId ? (
                    nameOf(row.districtId)
                  ) : (
                    <Field label={row.districtName || t("blank")}>
                      {(id) => (
                        <select
                          id={id}
                          value={districts[row.id] ?? ""}
                          onChange={(event) => setDistricts({ ...districts, [row.id]: event.target.value })}
                        >
                          <option value="">{t("choose")}</option>
                          {list.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                  )}
                </th>
                {COLUMNS.map((column) => (
                  <td key={column}>{row.values[column] ?? "–"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {decide.isError && <ErrorNotice error={decide.error} />}
      <div className="actions">
        <Button
          busy={decide.isPending}
          onClick={() => {
            const chosen = Object.fromEntries(Object.entries(districts).filter(([, value]) => value));
            decide.mutate({ path, body: { decision: "approved", districts: chosen } });
          }}
        >
          {t("approve")}
        </Button>
        <Button
          look="soft"
          busy={decide.isPending}
          onClick={() => decide.mutate({ path, body: { decision: "rejected" } })}
        >
          {t("reject")}
        </Button>
      </div>
    </Card>
  );
}

function Photo({ id }: { id: string }) {
  const { t } = useTranslation("review");
  const { user } = useAuth();
  const [url, setUrl] = useState<string>();
  const photo = useQuery({
    queryKey: ["review", "photo", id],
    queryFn: async () => apiPicture(`/api/v1/pest/reports/${id}/photo`, await user?.getIdToken()),
  });
  useEffect(() => {
    if (!photo.data) return;
    const made = URL.createObjectURL(photo.data);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [photo.data]);
  return url ? <img src={url} alt={t("photo")} /> : null;
}

function FarmerReview({ report, pests }: { report: Farmer; pests: Pest[] }) {
  const { t } = useTranslation(["review", "common"]);
  const format = useFormat();
  const language = useLanguage();
  const { nameOf } = useDistricts();
  const decide = useDecide();
  const [pest, setPest] = useState("");
  const path = `farmer-reports/${report.id}`;
  return (
    <Card className="form review-farmer">
      <h3>
        {t(`common:crops.${report.crop}`)}, {nameOf(report.districtId)}, {format.date(report.createdAt)}
      </h3>
      <p dir="auto">{report.symptoms}</p>
      {report.hasPhoto && <Photo id={report.id} />}
      <Field label={t("pest")}>
        {(id) => (
          <select id={id} value={pest} onChange={(event) => setPest(event.target.value)}>
            <option value="">{t("choose")}</option>
            {pests
              .filter((item) => item.crop === report.crop)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name[language]}
                </option>
              ))}
          </select>
        )}
      </Field>
      {decide.isError && <ErrorNotice error={decide.error} />}
      <div className="actions">
        <Button
          disabled={!pest}
          busy={decide.isPending}
          onClick={() => decide.mutate({ path, body: { decision: "approved", pest } })}
        >
          {t("confirm")}
        </Button>
        <Button
          look="soft"
          busy={decide.isPending}
          onClick={() => decide.mutate({ path, body: { decision: "rejected" } })}
        >
          {t("reject")}
        </Button>
      </div>
    </Card>
  );
}

function ReviewQueue() {
  const { t } = useTranslation("review");
  const call = useSignedApi();
  const query = useQuery({ queryKey: ["review"], queryFn: () => call<Queue>("/v1/admin/review") });
  if (query.isPending) return <Skeleton lines={6} />;
  if (query.isError) return <ErrorNotice error={query.error} onRetry={() => query.refetch()} />;
  const { official, farmers, pests } = query.data;
  return (
    <div className="review">
      <section aria-labelledby="farmers-title">
        <h2 id="farmers-title">{t("farmers")}</h2>
        {farmers.length === 0 && <p>{t("nothing")}</p>}
        {farmers.map((report) => (
          <FarmerReview key={report.id} report={report} pests={pests} />
        ))}
      </section>
      <section aria-labelledby="official-title">
        <h2 id="official-title">{t("official")}</h2>
        {official.length === 0 && <p>{t("nothing")}</p>}
        {official.map((report) => (
          <OfficialReview key={report.id} report={report} />
        ))}
      </section>
    </div>
  );
}

export default function Review() {
  const { t } = useTranslation("review");
  const me = useMe();
  // The server decides who may see the queue. This only avoids a confusing page.
  if (me.data?.role === "farmer") return <NotFound />;
  return (
    <PageShell title={t("title")} intro={t("intro")}>
      {me.isPending && <Skeleton lines={6} />}
      {me.isError && <ErrorNotice error={me.error} onRetry={() => me.refetch()} />}
      {me.data && <ReviewQueue />}
    </PageShell>
  );
}
