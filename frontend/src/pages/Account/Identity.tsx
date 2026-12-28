import type { User } from "firebase/auth";
import { useTranslation } from "react-i18next";
import { ErrorNotice, Notice } from "../../components/ui";
import { ApiError } from "../../lib/api";
import { serviceName, serviceOf } from "../../lib/services";
import { authErrorKey } from "../SignIn/authErrors";
import PasswordField from "../SignIn/PasswordField";

/** A fresh token, before data leaves or goes: by the password, or by the window of the service. */
export async function confirmIdentity(user: User, password: string) {
  const firebase = await import("../../lib/firebase");
  const service = serviceOf(user);
  return service ? firebase.confirmWith(user, service) : firebase.confirmPassword(user, password);
}

type Props = { user: User; password: string; onType: (password: string) => void; error: unknown };

/** Asks for the password. People without one read which window opens. */
export default function Identity({ user, password, onType, error }: Props) {
  const { t } = useTranslation("account");
  const service = serviceOf(user);
  const refusal = error && !(error instanceof ApiError) ? authErrorKey(error) : undefined;
  return (
    <>
      {service ? (
        <p>{t("confirmWith", { service: serviceName(service) })}</p>
      ) : (
        <PasswordField
          autoComplete="current-password"
          value={password}
          error={refusal && t(`authErrors.${refusal}`)}
          onChange={(event) => onType(event.target.value)}
        />
      )}
      {service && refusal && <Notice kind="error">{t(`authErrors.${refusal}`)}</Notice>}
      {error instanceof ApiError && <ErrorNotice error={error} />}
    </>
  );
}
