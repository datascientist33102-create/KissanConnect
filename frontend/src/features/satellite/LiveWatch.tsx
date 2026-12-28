import { useTranslation } from "react-i18next";
import { ErrorNotice, Notice, Skeleton } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { useCountryWatch, useDistrictWatch, type DistrictWatch } from "./useWatch";
import "./satellite.css";

function Facts({ watch, place }: { watch: DistrictWatch; place: string }) {
  const { t } = useTranslation("satellite");
  const format = useFormat();
  const { now, passes } = watch;
  const clear = passes.filter((item) => item.clear > 0).length;
  return (
    <div className="live-facts">
      {now ? (
        <>
          <p className="live-says">
            {now.compared
              ? t(`compared.${now.compared}`, { place, n: now.usual!.years })
              : t("compared.unknown", { place })}
          </p>
          <dl>
            <div>
              <dt>{t("image")}</dt>
              <dd>{format.date(now.day)}</dd>
            </div>
            <div>
              <dt>{t("greenness")}</dt>
              <dd>{format.number(now.greenness, 2)}</dd>
            </div>
            {now.usual && (
              <div>
                <dt>{t("usual")}</dt>
                <dd>{t("range", { low: format.number(now.usual.low, 2), high: format.number(now.usual.high, 2) })}</dd>
              </div>
            )}
          </dl>
        </>
      ) : (
        <Notice>{t(`state.${watch.state}`, { place })}</Notice>
      )}
      {passes.length > 0 && (
        <p>{t("passes", { n: passes.length, clear, day: format.day(passes[0].day) })}</p>
      )}
      <p className="live-limit">{t("limit")}</p>
    </div>
  );
}

/** What the newest satellite images show of the farmland in one district. Open to everybody. */
export default function LiveWatch({ district, place }: { district: string; place: string }) {
  const { t } = useTranslation("satellite");
  const format = useFormat();
  const query = useDistrictWatch(district);
  const country = useCountryWatch().data;
  const watch = query.data;
  return (
    <>
      <h2 id="live-title">{t("title", { place })}</h2>
      <p className="lead-text">{t("intro")}</p>
      {query.isPending && <Skeleton lines={6} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {watch && (
        <div className={watch.picture ? "live-watch" : undefined}>
          {watch.picture && (
            <figure className="live-picture">
              <img
                src={watch.picture.url}
                alt={t("picture", { place, day: format.date(watch.picture.day) })}
                width={512}
                height={512}
                loading="lazy"
                decoding="async"
              />
              <figcaption>{t("caption", { day: format.date(watch.picture.day) })}</figcaption>
            </figure>
          )}
          <Facts watch={watch} place={place} />
        </div>
      )}
      {country?.newestDay && (
        <p>{t("country", { day: format.date(country.newestDay), n: country.seen, all: country.watched })}</p>
      )}
      {watch && (
        <p className="source">
          {watch.checkedAt && t("checked", { time: format.dateTime(watch.checkedAt) })} <bdi>{watch.credit}</bdi>.{" "}
          {t("land")}{" "}
          <a href={watch.landSource.url} target="_blank" rel="noreferrer">
            <bdi>{watch.landSource.name}</bdi>
          </a>
        </p>
      )}
    </>
  );
}
