import { useQuery } from "@tanstack/react-query";
import { ChartLine } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import LineChart from "../../components/LineChart";
import {
  Button,
  EmptyState,
  ErrorNotice,
  Field,
  Notice,
  PageShell,
  Skeleton,
  TextField,
} from "../../components/ui";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import type { MandiRate, MandiSnapshot, PricePoint } from "./types";
import "./Mandi.css";

const PAGE_SIZE = 25;
const rowKey = (rate: MandiRate) => `${rate.market}|${rate.crop}|${rate.unit}`;

function TrendDialog({ rate, onClose }: { rate: MandiRate; onClose: () => void }) {
  const { t } = useTranslation("mandi");
  const format = useFormat();
  const dialog = useRef<HTMLDialogElement>(null);
  const query = new URLSearchParams({ market: rate.market, crop: rate.crop, unit: rate.unit });
  const history = useQuery({
    queryKey: ["mandi-history", rowKey(rate)],
    queryFn: () => api<{ points: PricePoint[] }>(`/v1/mandi/history?${query}`),
  });
  const points = history.data?.points ?? [];
  const first = points[0];
  const last = points.at(-1);

  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog ref={dialog} className="trend-dialog" onClose={onClose} aria-labelledby="trend-title">
      <h2 id="trend-title">{t("trendTitle", { crop: rate.crop, market: rate.market })}</h2>
      <p>{t("trendIntro", { unit: rate.unit })}</p>
      {history.isPending && <Skeleton />}
      {history.isError && <ErrorNotice error={history.error} onRetry={() => history.refetch()} />}
      {history.data && points.length < 2 && <Notice>{t("trendShort")}</Notice>}
      {first && last && points.length >= 2 && (
        <LineChart
          points={points.map((point) => ({ date: point.date, value: point.price }))}
          label={t("trendLabel", {
            first: format.rupees(first.price),
            from: format.day(first.date),
            last: format.rupees(last.price),
            to: format.day(last.date),
          })}
          formatValue={(value) => format.number(value)}
          formatDate={format.day}
        />
      )}
      <Button look="soft" onClick={() => dialog.current?.close()}>
        {t("close")}
      </Button>
    </dialog>
  );
}

export default function Mandi() {
  const { t } = useTranslation("mandi");
  const format = useFormat();
  const [search, setSearch] = useState("");
  const [market, setMarket] = useState("");
  const [sort, setSort] = useState("market");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<MandiRate | null>(null);
  const query = useQuery({ queryKey: ["mandi"], queryFn: () => api<MandiSnapshot>("/v1/mandi") });
  const rates = query.data?.rates;

  const markets = useMemo(() => [...new Set(rates?.map((rate) => rate.market))].sort(), [rates]);
  const rows = useMemo(() => {
    const words = search.trim().toLowerCase();
    return (rates ?? [])
      .filter((rate) => !market || rate.market === market)
      .filter((rate) =>
        `${rate.crop} ${rate.market} ${rate.district ?? ""}`.toLowerCase().includes(words),
      )
      .sort((a, b) =>
        sort === "market"
          ? a.market.localeCompare(b.market) || a.crop.localeCompare(b.crop)
          : (sort === "high" ? -1 : 1) * (a.price - b.price),
      );
  }, [market, rates, search, sort]);

  useEffect(() => setVisible(PAGE_SIZE), [market, search, sort]);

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
          <p role="status">{rows.length ? t("count", { count: rows.length }) : t("noMatch")}</p>
          {rows.length > 0 && (
            <table className="mandi-table">
              <thead>
                <tr>
                  {["crop", "market", "price", "unit", "date", "trend"].map((name) => (
                    <th key={name} scope="col">
                      {t(name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, visible).map((rate) => (
                  <tr key={rowKey(rate)}>
                    <th scope="row">{rate.crop}</th>
                    <td data-label={t("market")}>{rate.market}</td>
                    <td data-label={t("price")} className="mandi-price">
                      {format.rupees(rate.price)}
                    </td>
                    <td data-label={t("unit")}>
                      <bdi>{rate.unit}</bdi>
                    </td>
                    <td data-label={t("date")}>{format.day(rate.reportedOn)}</td>
                    <td>
                      <button
                        type="button"
                        className="trend-button"
                        aria-label={t("showTrend", { crop: rate.crop, market: rate.market })}
                        onClick={() => setSelected(rate)}
                      >
                        <ChartLine size={22} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {visible < rows.length && (
            <Button look="soft" onClick={() => setVisible(visible + PAGE_SIZE)}>
              {t("more")}
            </Button>
          )}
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
      {selected && <TrendDialog rate={selected} onClose={() => setSelected(null)} />}
    </PageShell>
  );
}
