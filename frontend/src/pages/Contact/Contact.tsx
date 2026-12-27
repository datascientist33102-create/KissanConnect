import { useMutation } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Button, ErrorNotice, Field, Notice, PageShell, PhotoFigure, TextField } from "../../components/ui";
import { api } from "../../lib/api";

export default function Contact() {
  const { t, i18n } = useTranslation("contact");
  const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL;
  const send = useMutation({
    mutationFn: (body: object) => api("/v1/contact", { method: "POST", body }),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    send.mutate({ ...values, language: i18n.language });
  }

  return (
    <PageShell title={t("title")} intro={t("intro")}>
      <div className="columns">
        <div className="form">
          {send.isSuccess ? (
            <Notice kind="success">{t("sent")}</Notice>
          ) : (
            <form className="form" onSubmit={submit}>
              <TextField label={t("name")} name="name" autoComplete="name" required maxLength={100} />
              <TextField
                label={t("email")}
                name="email"
                type="email"
                dir="ltr"
                autoComplete="email"
                required
                maxLength={254}
              />
              <Field label={t("message")} hint={t("messageHint")}>
                {(id, hintId) => (
                  <textarea
                    id={id}
                    aria-describedby={hintId}
                    name="message"
                    rows={6}
                    required
                    minLength={10}
                    maxLength={2000}
                  />
                )}
              </Field>
              {/* Bots fill this in; people never see it. */}
              <div className="visually-hidden" aria-hidden="true">
                <input name="website" tabIndex={-1} autoComplete="off" />
              </div>
              {send.isError && <ErrorNotice error={send.error} />}
              <Button type="submit" busy={send.isPending}>
                {t("send")}
              </Button>
            </form>
          )}
          {supportEmail && (
            <p>
              <Trans
                t={t}
                i18nKey="emailInstead"
                values={{ email: supportEmail }}
                components={{ a: <a href={`mailto:${supportEmail}`} /> }}
              />
            </p>
          )}
        </div>
        <PhotoFigure name="green" alt="" ratio={2} caption={t("urgent")} />
      </div>
    </PageShell>
  );
}
