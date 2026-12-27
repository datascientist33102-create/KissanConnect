import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { useMe } from "../../app/useMe";
import { Button, ErrorNotice, Field, Notice, PageShell, Skeleton, TextField } from "../../components/ui";
import {
  cornersOf,
  CROPS,
  currentSeason,
  IRRIGATION,
  useChangeField,
  useFields,
  type Field as SavedField,
} from "../../features/fields/useFields";
import BoundaryEditor from "../../features/map/BoundaryEditor";
import { toRing, type Corner } from "../../features/map/geometry";
import { savedDistrict, useDistricts } from "../../lib/district";
import NotFound from "../NotFound/NotFound";
import "./FieldEdit.css";

function FieldForm({ field, start }: { field?: SavedField; start: Corner }) {
  const { t } = useTranslation(["farm", "common"]);
  const navigate = useNavigate();
  const change = useChangeField();
  const season = field && currentSeason(field);
  const [corners, setCorners] = useState<Corner[]>(field ? cornersOf(field) : []);
  const [crop, setCrop] = useState(season?.crop ?? "wheat");
  const [incomplete, setIncomplete] = useState(false);
  const back = field ? `/farm/${field.id}` : "/farm";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIncomplete(corners.length < 3);
    if (corners.length < 3) return;
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const body = {
      ...values,
      sowingDate: values.sowingDate || null,
      // Only cotton asks for these two; for another crop they are not sent.
      ...(crop === "cotton" && { variety: values.variety.trim() || null, irrigation: values.irrigation || null }),
      boundary: { type: "Polygon", coordinates: [toRing(corners)] },
    };
    change.mutate(
      field ? { path: `/${field.id}`, method: "PATCH", body } : { path: "", method: "POST", body },
      { onSuccess: (saved) => navigate(`/farm/${saved!.id}`, { replace: true }) },
    );
  }

  return (
    <form className="field-form" onSubmit={submit}>
      <BoundaryEditor corners={corners} onChange={setCorners} start={start} />
      <div className="form">
        <TextField
          label={t("form.name")}
          hint={t("form.nameHint")}
          name="name"
          dir="auto"
          required
          maxLength={100}
          defaultValue={field?.name}
        />
        <Field label={t("form.crop")}>
          {(id) => (
            <select id={id} name="crop" value={crop} onChange={(event) => setCrop(event.target.value)}>
              {CROPS.map((item) => (
                <option key={item} value={item}>
                  {t(`common:crops.${item}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TextField
          label={t("form.sowing")}
          hint={t("form.sowingHint")}
          name="sowingDate"
          type="date"
          min="2017-01-01"
          defaultValue={season?.sowingDate ?? ""}
        />
        {crop === "cotton" && (
          <>
            <TextField
              label={t("form.variety")}
              hint={t("form.varietyHint")}
              name="variety"
              dir="auto"
              maxLength={60}
              pattern="[\p{L}\p{M}\p{N}_ .\(\)\/\-]*"
              title={t("form.varietyRule")}
              defaultValue={season?.crop === "cotton" ? (season.variety ?? "") : ""}
            />
            <Field label={t("form.irrigation")}>
              {(id) => (
                <select id={id} name="irrigation" defaultValue={season?.irrigation ?? ""}>
                  <option value="">{t("form.irrigationUnknown")}</option>
                  {IRRIGATION.map((item) => (
                    <option key={item} value={item}>
                      {t(`irrigation.${item}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </>
        )}
        <Field label={t("form.notes")}>
          {(id) => (
            <textarea id={id} name="notes" dir="auto" rows={3} maxLength={500} defaultValue={field?.notes ?? ""} />
          )}
        </Field>
        {incomplete && corners.length < 3 && <Notice kind="error">{t("form.needCorners")}</Notice>}
        {change.isError && <ErrorNotice error={change.error} />}
        <div className="actions">
          <Button type="submit" busy={change.isPending}>
            {t("form.save")}
          </Button>
          <Button look="soft" onClick={() => navigate(back)}>
            {t("form.cancel")}
          </Button>
        </div>
        <p className="source">{t("form.private")}</p>
      </div>
    </form>
  );
}

export default function FieldEdit() {
  const { t } = useTranslation("farm");
  const { id } = useParams();
  const fields = useFields();
  const me = useMe();
  const { list, error: noDistricts } = useDistricts();
  const field = fields.data?.find((item) => item.id === id);
  if (id && fields.data && !field) return <NotFound />;

  // Open the map near the farmer's district.
  const wanted = me.data?.profile.district || savedDistrict();
  const place = list.find((item) => item.id === wanted) ?? list.find((item) => item.id === "lahore");
  const waiting = id ? !field && !fields.isError : me.isPending || (!place && !noDistricts);

  return (
    <PageShell title={t(id ? "form.editTitle" : "form.newTitle")} intro={t("form.intro")}>
      {fields.isError && <ErrorNotice error={fields.error} onRetry={() => fields.refetch()} />}
      {waiting ? (
        <Skeleton lines={7} />
      ) : (
        !fields.isError && (
          <FieldForm key={id ?? "new"} field={field} start={place ? [place.lon, place.lat] : [74.36, 31.52]} />
        )
      )}
    </PageShell>
  );
}
