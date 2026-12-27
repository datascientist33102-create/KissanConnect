import { Printer, Share2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { Button, Card, ErrorNotice, Field, Notice, PageShell, TextField } from "../../components/ui";
import { COST_KEYS, estimateProfit, type CostKey } from "../../features/calculator/estimate";
import { currentSeason, useChangeField, useFields } from "../../features/fields/useFields";
import { useFormat } from "../../lib/format";
import { useCountUp } from "../../lib/useCountUp";
import "./Calculator.css";

const toNumber = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

export default function Calculator() {
  const { t } = useTranslation("calculator");
  const format = useFormat();
  const [inputs, setInputs] = useState({ acres: "1", yield: "", price: "" });
  const [unit, setUnit] = useState<"maund" | "kg">("maund");
  const [costs, setCosts] = useState<Partial<Record<CostKey, string>>>({});
  const [copied, setCopied] = useState(false);
  const [params] = useSearchParams();
  const fields = useFields().data;
  const change = useChangeField();
  const linked = fields?.find((field) => field.id === params.get("field"));
  const filled = useRef(false);

  // Opened from a field: start from its saved estimate, or at least its size.
  useEffect(() => {
    if (!linked || filled.current) return;
    filled.current = true;
    const saved = currentSeason(linked).estimate;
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
        <Card className="form">
          <h2>{t("crop")}</h2>
          <div className="form-grid">
            <TextField
              label={t("acres")}
              {...numberInput(inputs.acres, (acres) => setInputs({ ...inputs, acres }))}
            />
            <Field label={t("unit")}>
              {(id) => (
                <select id={id} value={unit} onChange={(event) => setUnit(event.target.value as "maund" | "kg")}>
                  <option value="maund">{t("units.maund")}</option>
                  <option value="kg">{t("units.kg")}</option>
                </select>
              )}
            </Field>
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
          <div className="form-grid">
            {COST_KEYS.map((key) => (
              <TextField
                key={key}
                label={t(`cost.${key}`)}
                placeholder="0"
                {...numberInput(costs[key] ?? "", (value) => setCosts({ ...costs, [key]: value }))}
              />
            ))}
          </div>
        </Card>
        <aside className="calculator-result">
          {result ? (
            <>
              <h2>{label}</h2>
              <p className={result.net < 0 ? "result-amount is-loss" : "result-amount"} aria-hidden="true">
                {format.rupees(shown)}
              </p>
              <p className="visually-hidden" role="status">
                {label}: {format.rupees(Math.abs(result.net))}
              </p>
              <dl>
                <dt>{t("revenue")}</dt>
                <dd>{format.rupees(result.revenue)}</dd>
                <dt>{t("expenses")}</dt>
                <dd>{format.rupees(result.expenses)}</dd>
                <dt>{t("costPerAcre")}</dt>
                <dd>{format.rupees(result.costPerAcre)}</dd>
                {yieldPerAcre > 0 && result.costPerAcre > 0 && (
                  <>
                    <dt>{t("breakEven")}</dt>
                    <dd>{format.rupees(result.costPerAcre / yieldPerAcre)}</dd>
                  </>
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
              {change.isError && <ErrorNotice error={change.error} />}
              {change.isSuccess && <Notice kind="success">{t("saved")}</Notice>}
              {copied && <Notice kind="success">{t("copied")}</Notice>}
            </>
          ) : (
            <p>{t("waiting")}</p>
          )}
        </aside>
      </div>
    </PageShell>
  );
}
