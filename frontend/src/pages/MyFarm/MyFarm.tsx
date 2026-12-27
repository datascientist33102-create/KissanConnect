import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { Button, EmptyState, ErrorNotice, PageShell, Skeleton, useErrorText } from "../../components/ui";
import FieldOutline from "../../features/fields/FieldOutline";
import { cornersOf, cropAge, currentSeason, useFields, type Field } from "../../features/fields/useFields";
import LazyFieldMap from "../../features/map/LazyFieldMap";
import RiskLevel from "../../features/pests/RiskLevel";
import { useFieldRisk } from "../../features/pests/useOutlook";
import { useDistricts } from "../../lib/district";
import { useFormat } from "../../lib/format";
import "./MyFarm.css";

/** The highest level of the coming days, or why it is not known. */
function RowRisk({ field }: { field: Field }) {
  const { t } = useTranslation(["alerts", "common"]);
  const errorText = useErrorText();
  const { risk, error } = useFieldRisk(field);
  if (!risk && !error) return <p>{t("common:loading")}</p>;
  return (
    <>
      <RiskLevel level={risk?.peak?.level} />
      {!risk?.peak && <p>{risk ? t(`risk.short.${risk.why}`) : errorText(error)}</p>}
    </>
  );
}

function FieldRow({ field }: { field: Field }) {
  const { t } = useTranslation(["farm", "common"]);
  const format = useFormat();
  const { nameOf } = useDistricts();
  const season = currentSeason(field);
  const age = cropAge(season.sowingDate);
  const place = nameOf(field.districtId);
  return (
    <li>
      <FieldOutline corners={cornersOf(field)} />
      <div className="farm-field">
        <h2>
          <bdi>{field.name}</bdi>
        </h2>
        <p>
          {t(`common:crops.${season.crop}`)}, {t("acres", { value: format.number(field.acres, 1) })}
          {place && `, ${place}`}
        </p>
        <p className="farm-age">{age === null ? t("notSown") : t("day", { count: age })}</p>
      </div>
      <div className="farm-risk">
        <RowRisk field={field} />
      </div>
      <Link className="button button-primary" to={`/farm/${field.id}`} aria-label={`${t("open")}: ${field.name}`}>
        {t("open")}
      </Link>
    </li>
  );
}

/** The map is large, so it loads only when the farmer asks for it. */
function FarmMap({ fields }: { fields: Field[] }) {
  const { t } = useTranslation("farm");
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [shapes] = useState(() =>
    fields.map((field) => ({ id: field.id, name: field.name, corners: cornersOf(field) })),
  );
  if (!open)
    return (
      <Button look="soft" onClick={() => setOpen(true)}>
        {t("showMap")}
      </Button>
    );
  return (
    <LazyFieldMap
      label={t("map.view")}
      fields={shapes}
      start={shapes[0].corners[0]}
      onSelect={(id) => navigate(`/farm/${id}`)}
    />
  );
}

export default function MyFarm() {
  const { t } = useTranslation("farm");
  const query = useFields();
  const fields = query.data;
  const addLink = (
    <Link className="button button-primary" to="/farm/new">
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
      {fields && fields.length > 0 && (
        <div className="my-farm">
          <ul className="plain-list">
            {fields.map((field) => (
              <FieldRow key={field.id} field={field} />
            ))}
          </ul>
          <div className="actions">
            {addLink}
            <Link className="button button-soft" to="/survey">
              {t("survey")}
            </Link>
          </div>
          <FarmMap key={fields.length} fields={fields} />
        </div>
      )}
    </PageShell>
  );
}
