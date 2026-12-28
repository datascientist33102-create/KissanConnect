import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, Field, Notice, useErrorText } from "../../components/ui";
import { ApiError } from "../../lib/api";
import { CROPS, currentSeason, type Field as FarmField } from "../fields/useFields";
import { useLanguage } from "../pests/usePests";
import { PhotoPicker } from "./PhotoPicker";
import { useCheckPhoto, type PhotoCheck } from "./usePhotoChecks";

type Props = { fields: FarmField[]; start: string | null; left: number; onDone: (check: PhotoCheck) => void };

/** The photo, the crop and, if the farmer likes, the field and a few words. */
export function CheckForm({ fields, start, left, onDone }: Props) {
  const { t } = useTranslation(["photo", "common"]);
  const language = useLanguage();
  const errorText = useErrorText();
  const check = useCheckPhoto();
  const [photo, setPhoto] = useState<File>();
  const [fieldId, setFieldId] = useState(fields.some(({ id }) => id === start) ? start! : "");
  const [crop, setCrop] = useState("");
  const [words, setWords] = useState("");
  const field = fields.find(({ id }) => id === fieldId);
  const chosenCrop = crop || (field ? currentSeason(field).crop : "wheat");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!photo) return;
    check.mutate({ photo, crop: chosenCrop, fieldId, words: words.trim(), language }, { onSuccess: onDone });
  }

  const { error } = check;
  const code = error instanceof ApiError ? error.code : "";
  return (
    <form className="form" onSubmit={submit}>
      <PhotoPicker photo={photo} onChange={setPhoto} />
      {fields.length > 0 && (
        <Field label={t("form.field")}>
          {(id) => (
            <select
              id={id}
              value={fieldId}
              onChange={(event) => {
                setFieldId(event.target.value);
                setCrop(""); // the crop of the field, until another one is chosen
              }}
            >
              <option value="">{t("form.noField")}</option>
              {fields.map(({ id: value, name }) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <Field label={t("form.crop")}>
        {(id) => (
          <select id={id} value={chosenCrop} onChange={(event) => setCrop(event.target.value)}>
            {CROPS.map((name) => (
              <option key={name} value={name}>
                {t(`common:crops.${name}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t("form.words")} hint={t("form.wordsHint")}>
        {(id, hintId) => (
          <textarea
            id={id}
            aria-describedby={hintId}
            dir="auto"
            rows={2}
            maxLength={500}
            value={words}
            onChange={(event) => setWords(event.target.value)}
          />
        )}
      </Field>
      <p className="photo-note">{t("form.outside")}</p>
      {error && <Notice kind="error">{t(`errors.${code}`, { defaultValue: "" }) || errorText(error)}</Notice>}
      <div>
        <Button type="submit" busy={check.isPending} disabled={!photo || left < 1}>
          {t("form.send")}
        </Button>
      </div>
      <p className="photo-note" role="status">
        {check.isPending ? t("form.looking") : t("form.left", { count: left })}
      </p>
    </form>
  );
}
