import { CircleCheck, CircleHelp, Eye, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import LineChart from "../../components/LineChart";
import { ErrorNotice, Field, Notice, Skeleton } from "../../components/ui";
import { useFormat } from "../../lib/format";
import {
  useHealth,
  usePictures,
  usePictureUrl,
  type Health,
  type Observation,
  type Picture,
} from "./useHealth";
import "./FieldHealth.css";

const icons = { good: CircleCheck, watch: Eye, stress: TriangleAlert, unknown: CircleHelp };

function FieldPicture({ picture }: { picture: Picture }) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  const { url, failed } = usePictureUrl(picture);
  const values = { date: format.date(picture.date) };
  return (
    <div className="field-picture">
      {url ? (
        <img src={url} alt={t(`health.alt.${picture.kind}`, values)} width={512} height={512} />
      ) : (
        <p role="status">{t(failed ? "health.pictureFailed" : "health.pictureLoading")}</p>
      )}
    </div>
  );
}

function Pictures({ fieldId, latest }: { fieldId: string; latest: string }) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  const pictures = usePictures(fieldId, latest);
  const [chosen, setChosen] = useState("");
  if (pictures.isPending) return <Skeleton lines={4} />;
  if (pictures.isError) return <ErrorNotice error={pictures.error} onRetry={() => pictures.refetch()} />;
  const days = [...new Set(pictures.data.map((picture) => picture.date))];
  if (!days.length) return null;
  const earlier = days.includes(chosen) ? chosen : (days[Math.min(2, days.length - 1)] ?? "");
  const shown = days.length > 1 ? [earlier, days[0]] : [days[0]];
  return (
    <section className="field-pictures">
      <h3>{t("health.pictures")}</h3>
      {days.length > 1 && (
        <Field label={t("health.compare")}>
          {(id) => (
            <select id={id} value={earlier} onChange={(event) => setChosen(event.target.value)}>
              {days.slice(1).map((day) => (
                <option key={day} value={day}>
                  {format.date(day)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <div className="field-picture-columns">
        {shown.map((day, i) => {
          const ofDay = pictures.data.filter((picture) => picture.date === day);
          return (
            <figure key={`${i}-${day}`}>
              <figcaption>
                <strong>{format.date(day)}</strong>
                <span>{t("health.cloud", { value: ofDay[0].sceneCloudPercent })}</span>
              </figcaption>
              {(["rgb", "ndvi"] as const).map((kind) => {
                const picture = ofDay.find((item) => item.kind === kind);
                return picture && <FieldPicture key={picture.id} picture={picture} />;
              })}
            </figure>
          );
        })}
      </div>
      <div className="ndvi-scale">
        <span>{t("health.bare")}</span>
        <span className="ndvi-ramp" aria-hidden="true" />
        <span>{t("health.dense")}</span>
      </div>
    </section>
  );
}

function ImageTable({ observations }: { observations: Observation[] }) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  const number = (value: number | null) => (value === null ? "–" : format.number(value, 2));
  return (
    <details>
      <summary>{t("health.table")}</summary>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={t("health.table")}>
        <table>
          <thead>
            <tr>
              {["date", "clear", "ndvi", "ndre", "ndmi"].map((column) => (
                <th key={column} scope="col">
                  {t(`health.column.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...observations].reverse().map((item) => (
              <tr key={item.date}>
                <th scope="row">{format.date(item.date)}</th>
                <td>{item.clearPercent}%</td>
                <td>{number(item.ndvi)}</td>
                <td>{number(item.ndre)}</td>
                <td>{number(item.ndmi)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Verdict({ health }: { health: Health }) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  const Icon = icons[health.badge];
  const percent = health.percentVsNormal;
  return (
    <div className={`health-verdict health-${health.badge}`}>
      <Icon size={30} aria-hidden="true" />
      <div>
        <strong>{t(`health.badge.${health.badge}`)}</strong>
        {health.reasons.map((reason) => (
          <p key={reason}>{t(`health.reason.${reason}`)}</p>
        ))}
        {percent !== null && percent < 0 && health.badge !== "good" && health.badge !== "unknown" && (
          <p>{t("health.percent", { value: -percent })}</p>
        )}
        {(health.badge === "watch" || health.badge === "stress") && <p>{t("health.scout")}</p>}
        {health.lastClearDate && (
          <p>{t("health.last", { date: format.date(health.lastClearDate) })}</p>
        )}
      </div>
    </div>
  );
}

/** What satellites saw of the field, how that compares, and the pictures that show it. */
export default function FieldHealth({ fieldId }: { fieldId: string }) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  const query = useHealth(fieldId);
  const health = query.data;
  const clear = health?.observations.filter((item) => item.ndvi !== null) ?? [];
  return (
    <section className="field-health" aria-labelledby="health-title">
      <h2 id="health-title">{t("health.title")}</h2>
      {query.isPending && <Skeleton lines={4} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {health && health.checkedUntil === null && <Notice>{t("health.waiting")}</Notice>}
      {health && health.checkedUntil !== null && !health.observations.length && (
        <Notice>{t("health.noImages")}</Notice>
      )}
      {health && health.observations.length > 0 && <Verdict health={health} />}
      {health && clear.length > 1 && (
        <div>
          <h3>{t("health.chart")}</h3>
          <p>{t("health.chartHelp")}</p>
          <LineChart
            points={clear.map((item) => ({ date: item.date, value: item.ndvi! }))}
            curve={health.curve.map((item) => ({ date: item.date, value: item.ndvi }))}
            band={health.normalBand}
            domain={[0, 1]}
            label={t("health.chartLabel", {
              count: clear.length,
              from: format.date(clear[0].date),
              first: format.number(clear[0].ndvi!, 2),
              to: format.date(clear[clear.length - 1].date),
              last: format.number(clear[clear.length - 1].ndvi!, 2),
            })}
            formatValue={(value) => format.number(value, 2)}
            formatDate={format.day}
          />
          <ul className="chart-key">
            <li>
              <span className="key-dot" aria-hidden="true" /> {t("health.key.image")}
            </li>
            {health.normalBand.length > 0 && (
              <li>
                <span className="key-band" aria-hidden="true" /> {t("health.key.normal")}
              </li>
            )}
          </ul>
        </div>
      )}
      {health?.lastClearDate && <Pictures fieldId={fieldId} latest={health.lastClearDate} />}
      {health && health.observations.length > 0 && <ImageTable observations={health.observations} />}
      {health && health.observations.length > 0 && (
        <p className="health-credit">
          {t("health.limits")} <span dir="ltr" lang="en">{health.credit}.</span>
        </p>
      )}
    </section>
  );
}
