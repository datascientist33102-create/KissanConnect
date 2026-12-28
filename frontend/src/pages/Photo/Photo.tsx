import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { Button, Card, ErrorNotice, Notice, PageHeader, PhotoFigure, Section, Skeleton } from "../../components/ui";
import { useFields } from "../../features/fields/useFields";
import { CheckForm } from "../../features/photos/CheckForm";
import { CheckList } from "../../features/photos/CheckList";
import { PhotoResult } from "../../features/photos/PhotoResult";
import { usePhotoChecks, type PhotoCheck } from "../../features/photos/usePhotoChecks";
import "./Photo.css";

const TIPS = ["light", "close", "both", "still"] as const;

function Tips() {
  const { t } = useTranslation("photo");
  return (
    <div className="photo-tips">
      <PhotoFigure name="ears" alt="" ratio={2} />
      <h2>{t("tips.title")}</h2>
      <ul>
        {TIPS.map((tip) => (
          <li key={tip}>{t(`tips.${tip}`)}</li>
        ))}
      </ul>
    </div>
  );
}

function NewResult({ check, onAgain, ...props }: { check: PhotoCheck; onAgain: () => void } & Omit<Parameters<typeof PhotoResult>[0], "check">) {
  const { t } = useTranslation("photo");
  const title = useRef<HTMLHeadingElement>(null);
  // The form is gone, so the focus goes on to the answer. A screen reader then reads it.
  useEffect(() => title.current?.focus(), []);
  return (
    <Card>
      <h2 ref={title} tabIndex={-1}>
        {t("result.title")}
      </h2>
      <PhotoResult check={check} {...props} />
      <div className="photo-again">
        <Button look="soft" onClick={onAgain}>
          {t("result.again")}
        </Button>
      </div>
    </Card>
  );
}

function SignedIn({ start }: { start: string | null }) {
  const { t } = useTranslation("photo");
  const checks = usePhotoChecks();
  const farm = useFields();
  const [made, setMade] = useState<PhotoCheck>();
  if (checks.isError || farm.isError)
    return (
      <ErrorNotice
        error={checks.error ?? farm.error}
        onRetry={() => void Promise.all([checks.refetch(), farm.refetch()])}
      />
    );
  if (!checks.data || !farm.data) return <Skeleton lines={6} />;
  const { available, dailyLimit, usedToday, checks: all } = checks.data;
  const fields = farm.data;
  return (
    <>
      {made ? (
        <NewResult key={made.id} check={made} fields={fields} onAgain={() => setMade(undefined)} />
      ) : (
        <div className="columns">
          {available ? (
            <CheckForm fields={fields} start={start} left={Math.max(0, dailyLimit - usedToday)} onDone={setMade} />
          ) : (
            <Notice kind="warning">{t("errors.photo_check_unavailable")}</Notice>
          )}
          <Tips />
        </div>
      )}
      <CheckList checks={all.filter(({ id }) => id !== made?.id)} fields={fields} />
    </>
  );
}

export default function Photo() {
  const { t } = useTranslation("photo");
  const { status, user } = useAuth();
  const [address] = useSearchParams();
  return (
    <Section>
      <PageHeader title={t("title")} intro={t("intro")} />
      {status === "loading" && <Skeleton lines={6} />}
      {user && <SignedIn start={address.get("field")} />}
      {status === "ready" && !user && (
        <div className="columns">
          <div className="form">
            <h2>{t("signedOut.title")}</h2>
            <ol className="photo-steps">
              <li>{t("signedOut.take")}</li>
              <li>{t("signedOut.read")}</li>
              <li>{t("signedOut.ask")}</li>
            </ol>
            <p>{t("result.limits")}</p>
            <p className="photo-note">{t("form.outside")}</p>
            <div>
              <Link className="button button-primary" to="/sign-in?next=/photo">
                {t("signedOut.signIn")}
              </Link>
            </div>
          </div>
          <Tips />
        </div>
      )}
    </Section>
  );
}
