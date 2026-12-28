import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorNotice } from "../../components/ui";
import { useFormat } from "../../lib/format";
import type { Field } from "../fields/useFields";
import { ALONE, PhotoResult, useCauseName } from "./PhotoResult";
import { useDeleteCheck, type PhotoCheck } from "./usePhotoChecks";

type Props = { check: PhotoCheck; fields: Field[]; deleting: boolean; onDelete: () => void };

function EarlierCheck({ check, fields, deleting, onDelete }: Props) {
  const { t } = useTranslation(["photo", "common"]);
  const format = useFormat();
  const causeName = useCauseName();
  const [open, setOpen] = useState(false); // the photo is loaded only when somebody looks at it
  const field = fields.find(({ id }) => id === check.fieldId);
  const causes = check.causes.map(causeName).join(t("list.comma"));
  // Never only the name of a disease: that would read like a diagnosis.
  const title = !check.usable
    ? t("result.notUsable")
    : ALONE.includes(check.causes[0].id)
      ? causes
      : t("list.could", { causes });
  return (
    <li>
      <strong>{title}</strong>
      <p className="photo-note">
        {t(`common:crops.${check.crop}`)}, {field && <><bdi>{field.name}</bdi>, </>}
        {format.dateTime(check.createdAt)}
      </p>
      <details onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>{t("list.show")}</summary>
        {open && <PhotoResult check={check} fields={fields} />}
      </details>
      <button type="button" className="link-button" disabled={deleting} onClick={onDelete}>
        {t("list.delete")}
      </button>
    </li>
  );
}

/** Earlier photos with their answers. Deleting one removes the photo from the server too. */
export function CheckList({ checks, fields }: { checks: PhotoCheck[]; fields: Field[] }) {
  const { t } = useTranslation("photo");
  const remove = useDeleteCheck();
  return (
    <div className="photo-list">
      <h2 id="checks-title">{t("list.title")}</h2>
      {remove.isError && <ErrorNotice error={remove.error} />}
      {checks.length === 0 && <p className="lead-text">{t("list.empty")}</p>}
      {checks.length > 0 && (
        <ul className="plain-list">
          {checks.map((check) => (
            <EarlierCheck
              key={check.id}
              check={check}
              fields={fields}
              deleting={remove.isPending}
              onDelete={() => remove.mutate(check.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
