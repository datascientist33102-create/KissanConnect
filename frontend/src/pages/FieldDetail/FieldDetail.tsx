import { ArrowLeft, MessageCircle, Pencil } from "lucide-react";
import { useMemo, useRef, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button, Card, ErrorNotice, Field, PageShell, Skeleton, TextField } from "../../components/ui";
import { estimateProfit } from "../../features/calculator/estimate";
import {
  cornersOf,
  cropAge,
  CROPS,
  currentSeason,
  useChangeField,
  useFields,
  type Field as SavedField,
} from "../../features/fields/useFields";
import FieldHealth from "../../features/fields/FieldHealth";
import FieldPests from "../../features/pests/FieldPests";
import LazyFieldMap from "../../features/map/LazyFieldMap";
import { useDistricts } from "../../lib/district";
import { useFormat } from "../../lib/format";
import NotFound from "../NotFound/NotFound";
import "./FieldDetail.css";

function CropSelect({ id }: { id: string }) {
  const { t } = useTranslation("common");
  return (
    <select id={id} name="crop">
      {CROPS.map((crop) => (
        <option key={crop} value={crop}>
          {t(`crops.${crop}`)}
        </option>
      ))}
    </select>
  );
}

function PastSeasonForm({ fieldId }: { fieldId: string }) {
  const { t } = useTranslation("farm");
  const change = useChangeField();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    change.mutate(
      { path: `/${fieldId}/past-seasons`, method: "POST", body },
      { onSuccess: () => form.reset() },
    );
  }

  return (
    <form className="form" onSubmit={save}>
      <h3>{t("detail.addPast")}</h3>
      <p>{t("detail.addPastHint")}</p>
      <div className="form-grid">
        <Field label={t("form.crop")}>{(id) => <CropSelect id={id} />}</Field>
        <TextField label={t("form.sowing")} name="sowingDate" type="date" min="2017-01-01" required />
        <TextField label={t("detail.harvested")} name="endedOn" type="date" min="2017-01-01" required />
      </div>
      {change.isError && <ErrorNotice error={change.error} />}
      {change.isSuccess && <p role="status">{t("detail.pastSaved")}</p>}
      <Button type="submit" look="soft" busy={change.isPending}>
        {t("detail.savePast")}
      </Button>
    </form>
  );
}

function SeasonCard({ field }: { field: SavedField }) {
  const { t } = useTranslation(["farm", "common", "calculator"]);
  const format = useFormat();
  const change = useChangeField();
  const season = currentSeason(field);
  const age = cropAge(season.sowingDate);
  const result = season.estimate && estimateProfit(season.estimate);
  const past = field.seasons.filter((item) => item.endedOn);

  function startSeason(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const body = { crop: values.crop, sowingDate: values.sowingDate || null };
    change.mutate(
      { path: `/${field.id}/seasons`, method: "POST", body },
      {
        onSuccess: () => {
          form.reset();
          form.closest("details")!.open = false;
        },
      },
    );
  }

  return (
    <Card className="form">
      <h2>{t("detail.season")}</h2>
      <p className="season-now">
        <strong>{t(`common:crops.${season.crop}`)}</strong>
        <span>{age === null ? t("notSown") : t("day", { count: age })}</span>
        {season.sowingDate && <span>{t("detail.sownOn", { date: format.date(season.sowingDate) })}</span>}
      </p>
      <p>
        {result ? (
          <>
            {t("detail.estimate")}: {t(`calculator:${result.net < 0 ? "loss" : "profit"}`)}{" "}
            <strong>{format.rupees(Math.abs(result.net))}</strong>
          </>
        ) : (
          t("detail.noEstimate")
        )}{" "}
        <Link to={`/calculator?field=${field.id}`}>{t("detail.openCalculator")}</Link>
      </p>
      <details>
        <summary>{t("detail.newSeason")}</summary>
        <form className="form" onSubmit={startSeason}>
          <p>{t("detail.newSeasonHint")}</p>
          <div className="form-grid">
            <Field label={t("form.crop")}>
              {(id) => <CropSelect id={id} />}
            </Field>
            <TextField label={t("form.sowing")} name="sowingDate" type="date" min="2017-01-01" />
          </div>
          {change.isError && <ErrorNotice error={change.error} />}
          <Button type="submit" look="soft" busy={change.isPending}>
            {t("detail.start")}
          </Button>
        </form>
      </details>
      <details>
        <summary>{t("detail.history")}</summary>
        {past.length > 0 && (
          <ul>
            {past.map((item) => (
              <li key={item.id}>
                {t(`common:crops.${item.crop}`)}
                {item.sowingDate && `, ${t("detail.sownOn", { date: format.date(item.sowingDate) })}`}
                {`, ${t("detail.ended", { date: format.date(item.endedOn!) })}`}
              </li>
            ))}
          </ul>
        )}
        <PastSeasonForm fieldId={field.id} />
      </details>
    </Card>
  );
}

function DeleteField({ field }: { field: SavedField }) {
  const { t } = useTranslation("farm");
  const navigate = useNavigate();
  const change = useChangeField();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button look="soft" onClick={() => dialog.current?.showModal()}>
        {t("detail.delete")}
      </Button>
      <dialog ref={dialog} className="confirm-dialog" aria-labelledby="delete-title">
        <div className="form">
          <h2 id="delete-title">{t("detail.delete")}</h2>
          <p>{t("detail.confirmDelete", { name: field.name })}</p>
          {change.isError && <ErrorNotice error={change.error} />}
          <div className="actions">
            <Button
              look="danger"
              busy={change.isPending}
              onClick={() =>
                change.mutate(
                  { path: `/${field.id}`, method: "DELETE" },
                  { onSuccess: () => navigate("/my-farm", { replace: true }) },
                )
              }
            >
              {t("detail.delete")}
            </Button>
            <Button look="soft" onClick={() => dialog.current?.close()}>
              {t("detail.keep")}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}

function FieldView({ field }: { field: SavedField }) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  const { nameOf } = useDistricts();
  const shapes = useMemo(
    () => [{ id: field.id, name: field.name, corners: cornersOf(field) }],
    [field],
  );
  return (
    <div className="field-detail">
      <div className="actions">
        <Link className="button button-soft" to="/my-farm">
          <ArrowLeft className="flip" size={18} aria-hidden="true" /> {t("detail.back")}
        </Link>
        <Link className="button button-soft" to={`/my-farm/${field.id}/edit`}>
          <Pencil size={18} aria-hidden="true" /> {t("detail.edit")}
        </Link>
        <Link className="button button-soft" to={`/advisor?field=${field.id}`}>
          <MessageCircle size={18} aria-hidden="true" /> {t("detail.ask")}
        </Link>
      </div>
      <div className="field-detail-columns">
        <SeasonCard field={field} />
        <LazyFieldMap label={t("map.view")} fields={shapes} start={shapes[0].corners[0]} />
      </div>
      <FieldHealth fieldId={field.id} />
      <FieldPests fieldId={field.id} sown={Boolean(currentSeason(field).sowingDate)} />
      <dl className="field-facts">
        <div>
          <dt>{t("detail.area")}</dt>
          <dd>{t("acres", { value: format.number(field.acres, 1) })}</dd>
        </div>
        <div>
          <dt>{t("detail.district")}</dt>
          <dd>{nameOf(field.districtId)}</dd>
        </div>
        {field.notes && (
          <div>
            <dt>{t("detail.notes")}</dt>
            <dd dir="auto">{field.notes}</dd>
          </div>
        )}
      </dl>
      <div>
        <DeleteField field={field} />
      </div>
    </div>
  );
}

export default function FieldDetail() {
  const { t } = useTranslation("farm");
  const { id } = useParams();
  const fields = useFields();
  const field = fields.data?.find((item) => item.id === id);
  if (fields.data && !field) return <NotFound />;
  return (
    <PageShell title={field?.name ?? t("title")}>
      {fields.isPending && <Skeleton lines={7} />}
      {fields.isError && <ErrorNotice error={fields.error} onRetry={() => fields.refetch()} />}
      {field && <FieldView field={field} />}
    </PageShell>
  );
}
