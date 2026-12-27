import { Printer, Share2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card, Field, Notice, PageShell, TextField } from "../../components/ui";
import { COST_KEYS, estimateProfit, type CostKey } from "../../features/calculator/estimate";
import { useFormat } from "../../lib/format";
import { useCountUp } from "../../lib/useCountUp";
import "./Calculator.css";

const toNumber = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

export default function Calculator() {
  const { t } = useTranslation("calculator");
  const format = useFormat();
  const [inputs, setInputs] = useState({ acres: "1", yield: "", price: "" });
  const [unit, setUnit] = useState("maund");
  const [costs, setCosts] = useState<Partial<Record<CostKey, string>>>({});
  const [copied, setCopied] = useState(false);

  const result = estimateProfit({
    acres: toNumber(inputs.acres),
    yieldPerAcre: toNumber(inputs.yield),
    pricePerUnit: toNumber(inputs.price),
    costsPerAcre: Object.fromEntries(COST_KEYS.map((key) => [key, Number(costs[key] || 0)])),
  });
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
                <select id={id} value={unit} onChange={(event) => setUnit(event.target.value)}>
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
