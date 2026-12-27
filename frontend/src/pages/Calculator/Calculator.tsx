import { Printer, Share2 } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { Button, Card, ErrorNotice, Field, Notice, PageShell, TextField } from "../../components/ui";
import { COST_KEYS, estimateProfit, type CostKey } from "../../features/calculator/estimate";
import { CROPS, currentSeason, useChangeField, useFields } from "../../features/fields/useFields";
import { useFormat } from "../../lib/format";
import { useCountUp } from "../../lib/useCountUp";
import "./Calculator.css";

const toNumber = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

export default function Calculator() {
  const { t } = useTranslation(["calculator", "common"]);
  const format = useFormat();
  const [inputs, setInputs] = useState({ acres: "1", yield: "", price: "" });
  const [crop, setCrop] = useState<string>("wheat");
  const [unit, setUnit] = useState<"maund" | "kg">("maund");
  const [costs, setCosts] = useState<Partial<Record<CostKey, string>>>({});
  const [copied, setCopied] = useState(false);
  const [params] = useSearchParams();
  const { status, user } = useAuth();
  const fields = useFields().data;
  const change = useChangeField();
  const linked = fields?.find((field) => field.id === params.get("field"));
  const filled = useRef(false);

  // Opened from a field: start from its saved estimate, or at least its size.
  useEffect(() => {
    if (!linked || filled.current) return;
    filled.current = true;
    const season = currentSeason(linked);
    const saved = season.estimate;
    setCrop(season.crop);
    if (!saved) {
      setInputs((now) => ({ ...now, acres: String(linked.acres) }));
      return;
    }
    setInputs({
      acres: String(saved.acres),
      yield: String(saved.yieldPerAcre),
      price: String(saved.pricePerUnit),
    });
    setUnit(saved.unit);
    setCosts(
      Object.fromEntries(Object.entries(saved.costsPerAcre).map(([key, value]) => [key, String(value)])),
    );
  }, [linked]);

  const estimate = {
    acres: toNumber(inputs.acres),
    yieldPerAcre: toNumber(inputs.yield),
    pricePerUnit: toNumber(inputs.price),
    costsPerAcre: Object.fromEntries(COST_KEYS.map((key) => [key, Number(costs[key] || 0)])),
  };
  const result = estimateProfit(estimate);
  const shown = useCountUp(Math.abs(result?.net ?? 0));
  const label = t(result && result.net < 0 ? "loss" : "profit");
  const yieldPerAcre = toNumber(inputs.yield);
  const largest = Math.max(result?.revenue ?? 0, result?.expenses ?? 0, 1);

  const numberInput = (value: string, onChange: (value: string) => void) => ({
    type: "number",
    inputMode: "decimal" as const,
    min: 0,
    step: "any",
    value,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  });

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = String(new FormData(event.currentTarget).get("field"));
    change.mutate({ path: `/${id}/estimate`, method: "PUT", body: { ...estimate, unit } });
  }

  async function share() {
    if (!result) return;
    const text = t("shareText", {
      crop: t(`common:crops.${crop}`),
      acres: inputs.acres,
      label,
      amount: format.rupees(Math.abs(result.net)),
    });
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      }
    } catch {
      // The person closed the share sheet; nothing to report.
    }
  }

  return (
    <PageShell title={t("title")} intro={t("intro")}>
      <div className="calculator">
        <div className="form">
          <div className="calculator-pair">
            <Field label={t("crop")}>
              {(id) => (
                <select id={id} value={crop} onChange={(event) => setCrop(event.target.value)}>
                  {CROPS.map((name) => (
                    <option key={name} value={name}>
                      {t(`common:crops.${name}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={t("unit")}>
              {(id) => (
                <select id={id} value={unit} onChange={(event) => setUnit(event.target.value as "maund" | "kg")}>
                  <option value="maund">{t("units.maund")}</option>
                  <option value="kg">{t("units.kg")}</option>
                </select>
              )}
            </Field>
          </div>
          <div className="calculator-numbers">
            <TextField
              label={t("acres")}
              {...numberInput(inputs.acres, (acres) => setInputs({ ...inputs, acres }))}
            />
            <TextField
              label={`${t("yield")}, ${t(`units.${unit}`)}`}
              {...numberInput(inputs.yield, (value) => setInputs({ ...inputs, yield: value }))}
            />
            <TextField
              label={t("price")}
              {...numberInput(inputs.price, (price) => setInputs({ ...inputs, price }))}
            />
          </div>
          <h2>{t("costs")}</h2>
          <div className="calculator-numbers">
            {COST_KEYS.map((key) => (
              <TextField
                key={key}
                label={t(`cost.${key}`)}
                placeholder="0"
                {...numberInput(costs[key] ?? "", (value) => setCosts({ ...costs, [key]: value }))}
              />
            ))}
          </div>
        </div>
        <Card className="calculator-result">
          {result ? (
            <>
              <h2>{label}</h2>
              <p className={result.net < 0 ? "big-number is-loss" : "big-number"} aria-hidden="true">
                {format.rupees(shown)}
              </p>
              <p className="visually-hidden" role="status">
                {label}: {format.rupees(Math.abs(result.net))}
              </p>
              <dl>
                {(["revenue", "expenses"] as const).map((name) => (
                  <div
                    key={name}
                    className={`calculator-bar is-${name}`}
                    style={{ "--part": `${(result[name] / largest) * 100}%` } as CSSProperties}
                  >
                    <dt>{t(name)}</dt>
                    <dd>{format.rupees(result[name])}</dd>
                  </div>
                ))}
                <div>
                  <dt>{t("costPerAcre")}</dt>
                  <dd>{format.rupees(result.costPerAcre)}</dd>
                </div>
                {yieldPerAcre > 0 && result.costPerAcre > 0 && (
                  <div>
                    <dt>{t("breakEven")}</dt>
                    <dd>{format.rupees(result.costPerAcre / yieldPerAcre)}</dd>
                  </div>
                )}
              </dl>
              <div className="actions no-print">
                <Button look="soft" onClick={() => void share()}>
                  <Share2 size={18} aria-hidden="true" /> {t("share")}
                </Button>
                <Button look="soft" onClick={() => window.print()}>
                  <Printer size={18} aria-hidden="true" /> {t("print")}
                </Button>
              </div>
              {fields && fields.length > 0 && (
                <form className="calculator-save no-print" onSubmit={save}>
                  <Field label={t("saveTo")}>
                    {(id) => (
                      <select id={id} name="field" required defaultValue={linked?.id ?? ""}>
                        <option value="">{t("choose")}</option>
                        {fields.map((field) => (
                          <option key={field.id} value={field.id}>
                            {field.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <Button type="submit" look="soft" busy={change.isPending}>
                    {t("save")}
                  </Button>
                </form>
              )}
              {status === "ready" && !user && (
                <p className="source no-print">
                  <Trans t={t} i18nKey="guest" components={{ a: <Link to="/sign-in?next=/calculator" /> }} />
                </p>
              )}
              {fields?.length === 0 && (
                <p className="no-print">
                  <Link to="/farm/new">{t("addField")}</Link>
                </p>
              )}
              {change.isError && <ErrorNotice error={change.error} />}
              {change.isSuccess && <Notice kind="success">{t("saved")}</Notice>}
              {copied && <Notice kind="success">{t("copied")}</Notice>}
            </>
          ) : (
            <p>{t("waiting")}</p>
          )}
        </Card>
      </div>
    </PageShell>
  );
}
