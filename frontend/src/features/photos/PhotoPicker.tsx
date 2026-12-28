import { Camera, ImageUp } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { usePictureUrl } from "./PrivatePhoto";

type Props = { photo?: File; onChange: (photo: File) => void };

/** Two buttons, because a phone with `capture` opens the camera and hides the saved photos. */
export function PhotoPicker({ photo, onChange }: Props) {
  const { t } = useTranslation("photo");
  const id = useId();
  const url = usePictureUrl(photo);
  const choice = (name: "camera" | "file", Icon: typeof Camera, look: string) => (
    <span className="photo-choice">
      <input
        id={`${id}-${name}`}
        className="visually-hidden"
        type="file"
        aria-describedby={`${id}-hint`}
        accept={name === "camera" ? "image/*" : "image/jpeg,image/png,image/webp"}
        capture={name === "camera" ? "environment" : undefined}
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          if (chosen) onChange(chosen);
          event.target.value = ""; // so that the same photo can be chosen again
        }}
      />
      <label className={`button ${look}`} htmlFor={`${id}-${name}`}>
        <Icon size={20} aria-hidden="true" />
        {t(`form.${name}`)}
      </label>
    </span>
  );
  return (
    <div className="photo-picker">
      <div className="actions">
        {choice("camera", Camera, "button-primary")}
        {choice("file", ImageUp, "button-soft")}
      </div>
      <p className="photo-note" id={`${id}-hint`}>
        {t("form.photoHint")}
      </p>
      <div role="status">
        {photo && (
          <>
            {url && <img className="report-photo" src={url} alt={t("form.preview")} />}
            <p className="photo-note" dir="auto">
              {photo.name}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
