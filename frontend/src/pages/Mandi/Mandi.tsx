import { useQuery } from "@tanstack/react-query";
import { ChartLine } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import LineChart from "../../components/LineChart";
import {
  Button,
  Card,
  EmptyState,
  ErrorNotice,
  Field,
  Notice,
  PageShell,
  Skeleton,
  Table,
  TextField,
} from "../../components/ui";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import type { MandiRate, MandiSnapshot, PricePoint } from "./types";
import "./Mandi.css";

const PAGE_SIZE = 25;

/** The names of crops and units in the language of the reader, or as stored if there is none. */
function useNames() {
  const { t } = useTranslation("mandi");
  return {
    crop: (rate: MandiRate) => t(`crops.${rate.crop}`, { defaultValue: rate.crop }),
    unit: (rate: MandiRate) => t(`units.${rate.unit}`, { defaultValue: rate.unit }),
  };
}
const rowKey = (rate: MandiRate) => `${rate.market}|${rate.crop}|${rate.unit}`;

function Trend({ rate }: { rate: MandiRate }) {
  const { t } = useTranslation("mandi");
  const format = useFormat();
  const name = useNames();
  const query = new URLSearchParams({ market: rate.market, crop: rate.crop, unit: rate.unit });
  const history = useQuery({
    queryKey: ["mandi-history", rowKey(rate)],
    queryFn: () => api<{ points: PricePoint[] }>(`/v1/mandi/history?${query}`),
  });
  const points = history.data?.points ?? [];
  const first = points[0];
  const last = points.at(-1);
  const summary =
    first && last && points.length >= 2
      ? t("trendLabel", {
          first: format.rupees(first.price),
          from: format.day(first.date),
          last: format.rupees(last.price),
          to: format.day(last.date),
        })
      : "";

  return (
    <>
      <h2>{t("trendTitle", { crop: name.crop(rate), market: rate.market })}</h2>
      <p className="lead-text">{t("trendIntro", { unit: name.unit(rate) })}</p>
      {history.isPending && <Skeleton />}
      {history.isError && <ErrorNotice error={history.error} onRetry={() => history.refetch()} />}
      {history.data && !summary && <Notice>{t("trendShort")}</Notice>}
      {summary && (
        <>
          <LineChart
            points={points.map((point) => ({ date: point.date, value: point.price }))}
            label={summary}
            formatValue={(value) => format.number(value)}
            formatDate={format.day}
            table={{ date: t("date"), value: t("price") }}
          />
          <p>{summary}</p>
        </>
      )}
    </>
  );
}

export default function Mandi() {
  const { t } = useTranslation("mandi");
  const format = useFormat();
  const name = useNames();
  const [search, setSearch] = useState("");
  const [market, setMarket] = useState("");
  const [sort, setSort] = useState("market");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<MandiRate | null>(null);
  const trend = useRef<HTMLDivElement>(null);
  const query = useQuery({ queryKey: ["mandi"], queryFn: () => api<MandiSnapshot>("/v1/mandi") });
  const rates = query.data?.rates;

  const markets = useMemo(() => [...new Set(rates?.map((rate) => rate.market))].sort(), [rates]);
  const rows = useMemo(() => {
    const words = search.trim().toLowerCase();
    return (rates ?? [])
      .filter((rate) => !market || rate.market === market)
      .filter((rate) =>
        `${rate.crop} ${name.crop(rate)} ${rate.market}`.toLowerCase().includes(words),
      )
      .sort((a, b) =>
        sort === "market"
          ? a.market.localeCompare(b.market) || a.crop.localeCompare(b.crop)
          : (sort === "high" ? -1 : 1) * (a.price - b.price),
      );
  }, [market, rates, search, sort]);

  useEffect(() => setVisible(PAGE_SIZE), [market, search, sort]);

  // The first row answers the question "how did it move?" before anybody asks.
  const shown = selected ?? rows[0];

  function show(rate: MandiRate) {
    setSelected(rate);
    // On a phone the trend stands below the table.
    trend.current?.scrollIntoView?.({ block: "nearest" });
  }

  return (
    <PageShell title={t("title")} intro={t("intro")}>
      {query.isPending && <Skeleton lines={6} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {query.data?.status === "stale" && <Notice kind="warning">{t("stale")}</Notice>}
      {rates?.length === 0 && (
        <EmptyState title={t("emptyTitle")}>
          <p>{t("emptyBody")}</p>
        </EmptyState>
      )}
      {rates && rates.length > 0 && (
        <>
          <div className="toolbar">
            <TextField
              label={t("search")}
              placeholder={t("searchHint")}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Field label={t("market")}>
              {(id) => (
                <select id={id} value={market} onChange={(event) => setMarket(event.target.value)}>
                  <option value="">{t("all")}</option>
                  {markets.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={t("sort")}>
              {(id) => (
                <select id={id} value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="market">{t("sortMarket")}</option>
                  <option value="high">{t("sortHigh")}</option>
                  <option value="low">{t("sortLow")}</option>
                </select>
              )}
            </Field>
          </div>
          <div className="mandi">
            <div>
              <p role="status">{rows.length ? t("count", { count: rows.length }) : t("noMatch")}</p>
              {rows.length > 0 && (
                <Table
                  caption={t("title")}
                  hideCaption
                  stacked
                  rows={rows.slice(0, visible)}
                  rowKey={rowKey}
                  columns={[
                    { key: "crop", label: t("crop"), cell: (rate) => name.crop(rate) },
                    { key: "market", label: t("market"), cell: (rate) => rate.market },
                    {
                      key: "price",
                      label: t("price"),
                      numeric: true,
                      cell: (rate) => (
                        <span>
                          <strong>{format.rupees(rate.price)}</strong> <small>/ <bdi>{name.unit(rate)}</bdi></small>
                        </span>
                      ),
                    },
                    { key: "date", label: t("date"), cell: (rate) => format.day(rate.reportedOn) },
                    {
                      key: "trend",
                      label: t("trend"),
                      cell: (rate) => (
                        <Button
                          look="soft"
                          className="trend-button"
                          aria-label={t("showTrend", { crop: name.crop(rate), market: rate.market })}
                          aria-pressed={rowKey(rate) === (shown && rowKey(shown))}
                          onClick={() => show(rate)}
                        >
                          <ChartLine size={22} aria-hidden="true" />
                        </Button>
                      ),
                    },
                  ]}
                />
              )}
              {visible < rows.length && (
                <Button look="soft" onClick={() => setVisible(visible + PAGE_SIZE)}>
                  {t("more")}
                </Button>
              )}
            </div>
            <div ref={trend} className="mandi-trend">
              {shown && (
                <Card>
                  <Trend key={rowKey(shown)} rate={shown} />
                </Card>
              )}
            </div>
          </div>
        </>
      )}
      {query.data && (
        <p className="source">
          <Trans
            t={t}
            i18nKey={query.data.fetchedAt ? "source" : "sourceNever"}
            values={{ time: query.data.fetchedAt ? format.dateTime(query.data.fetchedAt) : "" }}
            components={{ a: <a href={query.data.source} target="_blank" rel="noreferrer" /> }}
          />
        </p>
      )}
    </PageShell>
  );
}
