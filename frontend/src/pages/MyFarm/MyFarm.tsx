import { ChevronRight, Plus } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { EmptyState, ErrorNotice, PageShell, Skeleton } from "../../components/ui";
import { cornersOf, cropAge, currentSeason, useFields } from "../../features/fields/useFields";
import LazyFieldMap from "../../features/map/LazyFieldMap";
import { useDistricts } from "../../lib/district";
import { useFormat } from "../../lib/format";
import "./MyFarm.css";

export default function MyFarm() {
  const { t } = useTranslation(["farm", "common"]);
  const format = useFormat();
  const navigate = useNavigate();
  const { nameOf } = useDistricts();
  const query = useFields();
  const fields = query.data;
  const shapes = useMemo(
    () => fields?.map((field) => ({ id: field.id, name: field.name, corners: cornersOf(field) })),
    [fields],
  );
  const addLink = (
    <Link className="button button-primary" to="/my-farm/new">
      <Plus size={20} aria-hidden="true" /> {t("add")}
    </Link>
  );

  return (
    <PageShell title={t("title")} intro={t("intro")}>
      {query.isPending && <Skeleton lines={5} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {fields?.length === 0 && (
        <EmptyState title={t("emptyTitle")}>
          <p>{t("emptyBody")}</p>
          {addLink}
        </EmptyState>
      )}
      {fields && shapes && fields.length > 0 && (
        <div className="my-farm">
          <div className="my-farm-list">
            <ul>
              {fields.map((field) => {
                const season = currentSeason(field);
                const age = cropAge(season.sowingDate);
                return (
                  <li key={field.id}>
                    <Link to={`/my-farm/${field.id}`}>
                      <span>
                        <strong dir="auto">{field.name}</strong>
                        <span>
                          {t(`common:crops.${season.crop}`)} ·{" "}
                          {t("acres", { value: format.number(field.acres, 1) })} · {nameOf(field.districtId)}
                        </span>
                        <span>{age === null ? t("notSown") : t("day", { count: age })}</span>
                      </span>
                      <ChevronRight className="flip" size={22} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
            {addLink}
          </div>
          <LazyFieldMap
            key={fields.length}
            label={t("map.view")}
            fields={shapes}
            start={shapes[0].corners[0]}
            onSelect={(id) => navigate(`/my-farm/${id}`)}
          />
        </div>
      )}
    </PageShell>
  );
}
