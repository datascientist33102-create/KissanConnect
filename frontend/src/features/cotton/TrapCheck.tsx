import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { Button, ErrorNotice, Field, LevelChip, Notice, TextField } from "../../components/ui";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { currentSeason, type Field as SavedField } from "../fields/useFields";
import { averages, limitsReached, readCount, todayInPakistan, type NumberName, type Typed } from "./count";
import { useSaveCount, type CountInput, type Limits } from "./useCotton";

/** Refusals with words of their own; ErrorNotice knows the others. */
const REFUSED = ["count_date", "not_cotton", "too_many_counts", "rate_limited"];

function Result({ count, limits, inWords }: { count: Partial<CountInput>; limits?: Limits; inWords?: string }) {
  const { t } = useTranslation("cotton");
  const format = useFormat();
  const { perTrap, percent } = averages(count);
  const reached = limits && limitsReached(count, limits);
  return (
    <div className="count-result">
      {perTrap !== null && <p>{t("count.perTrap", { value: format.number(perTrap, 2) })}</p>}
      {percent !== null && <p>{t(`count.percent.${count.part}`, { value: format.number(percent, 2) })}</p>}
      {!reached && <p>{inWords ? t("count.compare", { limits: inWords }) : t("count.noLimits")}</p>}
      {reached && reached.length > 0 && (
        <>
          <p>
            <LevelChip level="alert" />
          </p>
          <p>{t("count.reached")}</p>
        </>
      )}
      {reached?.length === 0 && <p>{t("count.below")}</p>}
      {perTrap === null && <p>{t("count.noTraps")}</p>}
      {percent === null && <p>{t("count.noPlants")}</p>}
    </div>
  );
}

type Props = {
  /** The own cotton fields; undefined while nobody is signed in or the list is on its way. */
  fields?: SavedField[];
  field?: SavedField;
  onField: (id: string) => void;
  limits?: Limits;
  /** The limits as the guide words them, for when the numbers are missing. */
  inWords?: string;
};

/** Anybody can compare a count with the guide. Only somebody with a cotton field can save it. */
export default function TrapCheck({ fields, field, onField, limits, inWords }: Props) {
  const { t } = useTranslation("cotton");
  const format = useFormat();
  const { user } = useAuth();
  const form = useRef<HTMLFormElement>(null);
  const save = useSaveCount();
  const [read, setRead] = useState<ReturnType<typeof readCount>>();
  const today = todayInPakistan();
  const sowing = field && currentSeason(field).sowingDate;

  function look(saving: boolean) {
    const typed = Object.fromEntries(new FormData(form.current!)) as Typed;
    const now = readCount(typed, saving);
    save.reset();
    setRead(now);
    if (!saving || !now.ok || !field) return;
    save.mutate(
      { fieldId: field.id, body: { ...now.count, date: typed.date || today } },
      { onSuccess: () => form.current?.reset() },
    );
  }

  function check(event: FormEvent) {
    event.preventDefault();
    look(false);
  }

  const number = (name: NumberName, hint?: string) => {
    const problem = read?.problems[name];
    return (
      <TextField
        label={t(`count.${name}`)}
        hint={hint}
        name={name}
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        error={problem && t(`count.problem.${problem.key}`, { min: problem.min, max: format.number(problem.max) })}
      />
    );
  };
  const refusal = save.error instanceof ApiError && REFUSED.includes(save.error.code) ? save.error.code : undefined;

  return (
    <form
      ref={form}
      className="form trap-check"
      noValidate
      onSubmit={check}
      onChange={() => {
        // An old answer must not stand below new numbers.
        if (read?.ok) setRead(undefined);
        if (!save.isPending) save.reset();
      }}
    >
      <h2 id="count-title">{t("count.title")}</h2>
      <p className="lead-text">{t("count.intro")}</p>
      {fields && field && (
        <div className="form-grid">
          <Field label={t("count.field")}>
            {(id) => (
              <select id={id} value={field.id} onChange={(event) => onField(event.target.value)}>
                {fields.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <TextField label={t("count.date")} name="date" type="date" defaultValue={today} min={sowing ?? undefined} max={today} />
        </div>
      )}
      <div className="form-grid">
        {number("traps")}
        {number("moths")}
        {number("nights", t("count.nightsHint"))}
      </div>
      <div className="form-grid">
        <Field label={t("count.part")}>
          {(id) => (
            <select id={id} name="part" defaultValue="bolls">
              <option value="bolls">{t("count.bolls")}</option>
              <option value="flowers">{t("count.flowers")}</option>
            </select>
          )}
        </Field>
        {number("checked")}
        {number("damaged")}
      </div>
      <div className="actions">
        <Button type="submit">{t("count.check")}</Button>
        {field && (
          <Button look="soft" busy={save.isPending} onClick={() => look(true)}>
            {t("count.save")}
          </Button>
        )}
      </div>
      <div aria-live="polite">
        {read?.empty && <Notice kind="warning">{t("count.empty")}</Notice>}
        {read?.ok && <Result count={read.count} limits={limits} inWords={inWords} />}
        {save.isSuccess && <p className="count-saved">{t("count.saved")}</p>}
      </div>
      {save.isError &&
        (refusal ? <Notice kind="error">{t(`count.refused.${refusal}`)}</Notice> : <ErrorNotice error={save.error} />)}
      <p className="source">
        {limits
          ? t("count.limits", { moths: format.number(limits.mothsPerTrap, 1), percent: format.number(limits.damagePercent, 1) })
          : inWords && t("count.limitsInWords", { limits: inWords })}{" "}
        {!limits?.confirmed && t("count.unconfirmed")}
      </p>
      {!user && (
        <p>
          {t("count.signedOut")} <Link to="/sign-in?next=/cotton">{t("count.signIn")}</Link>
        </p>
      )}
      {fields?.length === 0 && (
        <p>
          {t("count.noField")} <Link to="/farm/new">{t("addField")}</Link>
        </p>
      )}
    </form>
  );
}
