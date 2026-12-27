import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import LineChart from "../../components/LineChart";
import { ErrorNotice, Notice, PageHeader, Section, Skeleton } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { usePictureUrl } from "../fields/useHealth";
import type { OutlookDay } from "../pests/useOutlook";
import RiskLevel from "../pests/RiskLevel";
import { useLanguage } from "../pests/usePests";
import ShareReport from "./ShareReport";
import { Progress, useStateText } from "./SurveyList";
import { useSurvey, type Report, type Survey } from "./useSurveys";
import WeakAreas from "./WeakAreas";

const byScore = (best: OutlookDay, day: OutlookDay) => ((day.score ?? -1) > (best.score ?? -1) ? day : best);

/** The sentences of a report. The page and the shared text use the same ones. */
function useReportWords(report: Report) {
  const { t } = useTranslation(["survey", "farm", "alerts", "common"]);
  const format = useFormat();
  const language = useLanguage();
  const { growth, pestRisk, image } = report;
  const day = (date: string) => t("dayName", { weekday: format.weekday(date), day: format.day(date) });
  const pestName = (id?: string) => pestRisk.pests.find(({ pest }) => pest.id === id)?.pest.name[language] ?? t("step.aPest");

  const picture = t("image.taken", {
    date: format.date(image.date),
    cloud: format.number(image.sceneCloudPercent),
    clear: format.number(image.clearPercent),
  });
  const growthLines = [
    t("growth.now", { value: format.number(growth.ndvi, 2), date: format.date(image.date) }),
    ...growth.reasons.map((reason) =>
      reason === "no_comparison" ? t("growth.noComparison") : t(`farm:health.reason.${reason}`),
    ),
    growth.change10d === null
      ? t("growth.trend.unknown")
      : t(`growth.trend.${growth.trend}`, { value: format.number(Math.abs(growth.change10d), 2) }),
    ...(growth.percentVsNormal === null
      ? []
      : [
          t(growth.percentVsNormal < 0 ? "growth.below" : "growth.above", {
            value: format.number(Math.abs(growth.percentVsNormal)),
          }),
        ]),
  ];
  const pests = pestRisk.pests.map(({ pest, days }) => {
    const highest = days.length ? days.reduce(byScore) : undefined;
    const gaps = days.filter(({ score }) => score === null).length;
    const name = pest.name[language];
    let text = t("pest.unknown");
    if (highest?.level)
      text = t("pest.highest", {
        day: day(highest.date),
        score: highest.score,
        level: t(`common:levels.${highest.level}`),
      });
    // A gap could hide the one day that matters, so a quiet week is then not known to be quiet.
    const unsure = highest?.level === "low" && gaps > 0;
    if (highest?.level && gaps) text += ` ${t(unsure ? "pest.unsure" : "pest.gaps", { n: gaps })}`;
    return { id: pest.id, name, text, level: unsure ? null : (highest?.level ?? null) };
  });
  const noPests = pests.length ? "" : t(`pest.why.${pestRisk.reason ?? "not_ready"}`);
  const steps = report.nextSteps.map(({ code, pest, date }) =>
    t(`step.${code}`, { pest: pestName(pest), day: date ? day(date) : "" }),
  );
  const badge = t(`farm:health.badge.${growth.badge}`);

  const shared = [
    t("share.title"),
    `${t(`common:crops.${report.field.crop}`)}. ${t("report.madeOn", { date: format.date(report.madeOn) })}`,
    picture,
    `${t("growth.title")}: ${badge}. ${growthLines.join(" ")}`,
    `${t("pest.title")}${pestRisk.preview ? ` (${t("pest.preview")})` : ""}: ${noPests || pests.map(({ name, text }) => `${name}: ${text}`).join(" ")}`,
    `${t("step.title")}: ${steps.join(" ")}`,
    t("report.limits"),
  ].join("\n");
  return { picture, badge, growthLines, pests, noPests, steps, shared };
}

function ReportPicture({ survey, report, kind }: { survey: Survey; report: Report; kind: "rgb" | "ndvi" }) {
  const { t } = useTranslation(["survey", "farm"]);
  const format = useFormat();
  const { url, failed } = usePictureUrl({
    id: `survey-${survey.id}-${kind}`,
    date: report.image.date,
    kind,
    sceneCloudPercent: report.image.sceneCloudPercent,
    url: `/api/v1/surveys/${survey.id}/pictures/${kind}`,
  });
  return (
    <figure>
      <div className="report-picture">
        {url ? (
          <img
            src={url}
            alt={t(`farm:health.alt.${kind}`, { date: format.date(report.image.date) })}
            width={512}
            height={512}
          />
        ) : (
          <p role="status">{t(failed ? "farm:health.pictureFailed" : "farm:health.pictureLoading")}</p>
        )}
      </div>
      <figcaption>{t(`image.${kind}`)}</figcaption>
    </figure>
  );
}

function ReportView({ survey, report }: { survey: Survey; report: Report }) {
  const { t } = useTranslation(["survey", "farm", "alerts", "common"]);
  const format = useFormat();
  const words = useReportWords(report);
  const { field, growth, image, pestRisk } = report;
  const facts = [
    t(`common:crops.${field.crop}`),
    t("farm:acres", { value: format.number(field.acres, 1) }),
    field.cropAge === null ? "" : t("farm:day", { count: field.cropAge }),
    t("report.madeOn", { date: format.date(report.madeOn) }),
  ];
  return (
    <>
      <PageHeader
        title={t("report.title", { name: `\u2068${field.name}\u2069` })}
        intro={facts.filter(Boolean).join(t("farm:detail.comma"))}
      />
      <ShareReport text={words.shared} />
      <div className="report-parts">
        <section aria-labelledby="image-title" className="report-image">
          <h2 id="image-title">{t("image.title")}</h2>
          <p>{words.picture}</p>
          {image.pictures.length ? (
            <div className="report-pictures">
              {image.pictures.map((kind) => (
                <ReportPicture key={kind} survey={survey} report={report} kind={kind} />
              ))}
            </div>
          ) : (
            <p>{t("image.none")}</p>
          )}
          <p className="source" dir="ltr" lang="en">
            {image.credit}
          </p>
        </section>

        <section aria-labelledby="growth-title">
          <h2 id="growth-title">{t("growth.title")}</h2>
          <p className="report-badge">{words.badge}</p>
          {words.growthLines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {growth.observations.length > 1 && (
            <>
              <h3>{t("growth.chart")}</h3>
              <LineChart
                points={growth.observations.map(({ date, ndvi }) => ({ date, value: ndvi }))}
                domain={[0, 1]}
                label={`${t("growth.chart")}. ${words.growthLines[0]}`}
                formatValue={(value) => format.number(value, 2)}
                formatDate={format.day}
                table={{ date: t("growth.day"), value: t("farm:health.column.ndvi") }}
              />
              <p className="source">{t("farm:health.chartHelp")}</p>
            </>
          )}
        </section>

        <WeakAreas facts={report.weakAreas} />

        <section aria-labelledby="pest-title">
          <h2 id="pest-title">{t("pest.title")}</h2>
          {pestRisk.old && pestRisk.updatedAt && (
            <Notice kind="warning">{t("pest.old", { time: format.dateTime(pestRisk.updatedAt) })}</Notice>
          )}
          {words.noPests && <p>{words.noPests}</p>}
          {words.pests.length > 0 && (
            <ul className="plain-list">
              {words.pests.map(({ id, name, text, level }) => (
                <li key={id}>
                  <h3>{name}</h3>
                  <RiskLevel level={level} />
                  <p>{text}</p>
                </li>
              ))}
            </ul>
          )}
          {pestRisk.preview && words.pests.length > 0 && <p className="source">{t("alerts:preview")}</p>}
          {pestRisk.updatedAt && (
            <p className="source">
              {t("alerts:risk.updated", { time: format.dateTime(pestRisk.updatedAt) })}{" "}
              <a href={pestRisk.source.url} target="_blank" rel="noreferrer">
                {pestRisk.source.name}
              </a>
            </p>
          )}
        </section>

        <section aria-labelledby="step-title">
          <h2 id="step-title">{t("step.title")}</h2>
          <ol className="report-steps">
            {words.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>

        {survey.worry && (
          <section aria-labelledby="worry-title">
            <h2 id="worry-title">{t("report.worry")}</h2>
            <p dir="auto" className="survey-words">
              {survey.worry}
            </p>
            <p className="source">{t("report.worryNote")}</p>
          </section>
        )}
      </div>
      <p className="source">{t("report.limits")}</p>
      <div className="actions no-print">
        <Link className="button button-soft" to={`/farm/${survey.fieldId}`}>
          {t("report.toField")}
        </Link>
      </div>
    </>
  );
}

/** One survey, opened from the list. Only its owner can load it. */
export default function SurveyReport({ id }: { id: string }) {
  const { t } = useTranslation("survey");
  const query = useSurvey(id);
  const stateText = useStateText();
  const top = useRef<HTMLDivElement>(null);
  // The address changes only behind the question mark, so the page has to go to the top itself.
  useEffect(() => top.current?.focus(), []);
  const survey = query.data;
  return (
    <div ref={top} tabIndex={-1} className="survey-report">
      <Section>
        <Link className="survey-back no-print" to="/survey">
          {t("report.back")}
        </Link>
        {query.isPending && <Skeleton lines={7} />}
        {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
        {survey?.report && <ReportView survey={survey} report={survey.report} />}
        {survey && !survey.report && (
          <>
            <PageHeader title={survey.fieldName} />
            <Progress status={survey.status} />
            <p>{stateText(survey)}</p>
          </>
        )}
      </Section>
    </div>
  );
}
