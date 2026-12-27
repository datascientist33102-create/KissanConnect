import { CircleCheck, CircleHelp, Eye, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import LineChart from "../../components/LineChart";
import { Compare, ErrorNotice, Field, Notice, Section, Skeleton, Table } from "../../components/ui";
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

/** The same place on two days, in natural colour. */
function BeforeAndNow({ before, after }: { before: Picture; after: Picture }) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  const files = [usePictureUrl(before), usePictureUrl(after)];
  if (!files[0].url || !files[1].url)
    return (
      <div className="field-picture">
        <p role="status">
          {t(files.some((file) => file.failed) ? "health.pictureFailed" : "health.pictureLoading")}
        </p>
      </div>
    );
  const side = (picture: Picture, src: string) => ({
    src,
    alt: t("health.alt.rgb", { date: format.date(picture.date) }),
    label: format.day(picture.date),
  });
  return (
    <Compare
      label={t("health.slider", { from: format.date(before.date), to: format.date(after.date) })}
      before={side(before, files[0].url)}
      after={side(after, files[1].url)}
    />
  );
}

/** Every picture stands with its date and how cloudy that day was. */
function Taken({ picture }: { picture: Picture }) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  return (
    <>
      <strong>{format.date(picture.date)}</strong>{" "}
      <span>{t("health.cloud", { value: format.number(picture.sceneCloudPercent) })}</span>
    </>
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
  const ofKind = (kind: Picture["kind"]) =>
    shown.flatMap((day) => pictures.data.find((item) => item.date === day && item.kind === kind) ?? []);
  const colour = ofKind("rgb");
  const green = ofKind("ndvi");
  return (
    <div className="field-pictures">
      {colour.length === 2 ? (
        <BeforeAndNow before={colour[0]} after={colour[1]} />
      ) : (
        colour.map((picture) => <FieldPicture key={picture.id} picture={picture} />)
      )}
      <ul className="picture-days">
        {colour.map((picture) => (
          <li key={picture.id}>
            <Taken picture={picture} />
          </li>
        ))}
      </ul>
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
      {green.length > 0 && (
        <>
          <h3>{t("health.greenMaps")}</h3>
          <div className="field-picture-columns">
            {green.map((picture) => (
              <figure key={picture.id}>
                <FieldPicture picture={picture} />
                <figcaption>
                  <Taken picture={picture} />
                </figcaption>
              </figure>
            ))}
          </div>
          <div className="ndvi-scale">
            <span>{t("health.bare")}</span>
            <span className="ndvi-ramp" aria-hidden="true" />
            <span>{t("health.dense")}</span>
          </div>
        </>
      )}
    </div>
  );
}

function ImageTable({ observations }: { observations: Observation[] }) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  const value = (key: "ndvi" | "ndre" | "ndmi") => ({
    key,
    label: t(`health.column.${key}`),
    numeric: true,
    cell: (item: Observation) => (item[key] === null ? "–" : format.number(item[key], 2)),
  });
  return (
    <details>
      <summary>{t("health.table")}</summary>
      <Table
        caption={t("health.table")}
        hideCaption
        columns={[
          { key: "date", label: t("health.column.date"), cell: (item) => format.date(item.date) },
          { key: "clear", label: t("health.column.clear"), numeric: true, cell: (item) => `${item.clearPercent}%` },
          { key: "cloud", label: t("health.column.cloud"), numeric: true, cell: (item) => `${format.number(item.sceneCloudPercent)}%` },
          value("ndvi"),
          value("ndre"),
          value("ndmi"),
        ]}
        rows={[...observations].reverse()}
        rowKey={(item) => item.date}
      />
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
  const last = clear[clear.length - 1];
  const words = last && {
    count: clear.length,
    from: format.date(clear[0].date),
    first: format.number(clear[0].ndvi!, 2),
    to: format.date(last.date),
    last: format.number(last.ndvi!, 2),
  };
  return (
    <Section aria-labelledby="health-title">
      <div className="columns">
        {health?.lastClearDate && <Pictures fieldId={fieldId} latest={health.lastClearDate} />}
        <div className="field-growth">
          <h2 id="health-title">{t("health.title")}</h2>
          {query.isPending && <Skeleton lines={4} />}
          {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
          {health && health.checkedUntil === null && <Notice>{t("health.waiting")}</Notice>}
          {health && health.checkedUntil !== null && !health.observations.length && (
            <Notice>{t("health.noImages")}</Notice>
          )}
          {health && health.observations.length > 0 && <Verdict health={health} />}
          {health && clear.length > 1 && (
            <>
              <p className="lead-text">
                {t("health.growth", words)} {t("health.chartHelp")}
              </p>
              <h3>{t("health.chart")}</h3>
              <LineChart
                points={clear.map((item) => ({ date: item.date, value: item.ndvi! }))}
                curve={health.curve.map((item) => ({ date: item.date, value: item.ndvi }))}
                band={health.normalBand}
                domain={[0, 1]}
                label={t("health.chartLabel", words)}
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
            </>
          )}
          {health && health.observations.length > 0 && (
            <>
              <ImageTable observations={health.observations} />
              <p className="health-credit">
                {t("health.limits")}{" "}
                <span dir="ltr" lang="en">
                  {health.credit}.
                </span>
              </p>
            </>
          )}
        </div>
      </div>
    </Section>
  );
}
