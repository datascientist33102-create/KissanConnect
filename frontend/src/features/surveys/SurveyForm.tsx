import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, Field, Notice } from "../../components/ui";
import type { Field as SavedField } from "../fields/useFields";
import SurveyError from "./SurveyError";
import { useChangeSurvey } from "./useSurveys";

/** Ask for a report about one of your own fields. */
export default function SurveyForm({ fields, start }: { fields: SavedField[]; start: string | null }) {
  const { t } = useTranslation("survey");
  const change = useChangeSurvey();
  const [fieldId, setFieldId] = useState(fields.find(({ id }) => id === start)?.id ?? fields[0].id);
  const [worry, setWorry] = useState("");

  function send(event: FormEvent) {
    event.preventDefault();
    change.mutate({ ask: fieldId, worry: worry.trim() }, { onSuccess: () => setWorry("") });
  }

  return (
    <form className="form" onSubmit={send}>
      <Field label={t("form.field")}>
        {(id) => (
          <select
            id={id}
            value={fieldId}
            onChange={(event) => {
              setFieldId(event.target.value);
              change.reset();
            }}
          >
            {fields.map((field) => (
              <option key={field.id} value={field.id}>
                {field.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <fieldset className="survey-kinds">
        <legend>{t("form.kind")}</legend>
        {(["space", "visit"] as const).map((kind) => (
          <div key={kind}>
            <label>
              <input
                type="radio"
                name="kind"
                value={kind}
                defaultChecked={kind === "space"}
                disabled={kind === "visit"}
                aria-describedby={`survey-${kind}`}
              />
              {t(`kind.${kind}.name`)}
            </label>
            <p id={`survey-${kind}`}>{t(`kind.${kind}.text`)}</p>
          </div>
        ))}
      </fieldset>
      <Field label={t("form.worry")} hint={t("form.worryHint")}>
        {(id, hintId) => (
          <textarea
            id={id}
            aria-describedby={hintId}
            maxLength={500}
            dir="auto"
            value={worry}
            onChange={(event) => setWorry(event.target.value)}
          />
        )}
      </Field>
      <div className="actions">
        <Button type="submit" busy={change.isPending}>
          {t("form.send")}
        </Button>
      </div>
      {change.isError && <SurveyError error={change.error} />}
      <div role="status">{change.isSuccess && <Notice kind="success">{t("form.sent")}</Notice>}</div>
    </form>
  );
}
