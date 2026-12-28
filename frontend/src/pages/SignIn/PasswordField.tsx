import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Field } from "../../components/ui";
import "./PasswordField.css";

type Props = ComponentProps<"input"> & { hint?: string; error?: string };

/** A password with a button that shows what was typed. */
export default function PasswordField({ hint, error, ...props }: Props) {
  const { t } = useTranslation("account");
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <Field label={t("password")} hint={hint} error={error}>
      {(id, hintId) => (
        <div className="password">
          <input
            {...props}
            id={id}
            type={shown ? "text" : "password"}
            dir="ltr"
            // A shown password is plain text for a phone keyboard, which must not "correct" it.
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            aria-describedby={hintId}
            aria-invalid={error ? true : undefined}
          />
          <button type="button" aria-controls={id} onClick={() => setShown(!shown)}>
            <Icon size={20} aria-hidden="true" />
            <span className="visually-hidden">{t(shown ? "hidePassword" : "showPassword")}</span>
          </button>
        </div>
      )}
    </Field>
  );
}
