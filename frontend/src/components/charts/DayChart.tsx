import { useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Table } from "../ui/Table";
import { stepOf, ticksFor, useWidth } from "./scale";
import "./charts.css";

export type DaySeries = { key: string; label: string; values: (number | null)[] };
type Props = {
  title: string;
  /** What the numbers mean, worked out from them. */
  sentence: string;
  /** The unit, written above the axis. */
  unit: string;
  dates: string[];
  /** One or two measures with the same unit. A missing value leaves a gap. */
  series: DaySeries[];
  bars?: boolean;
  /** The first day of the forecast. A line marks it. */
  now?: { date: string; label: string };
  words: { day: string; missing: string };
  formatValue: (value: number) => string;
  formatTick: (value: number) => string;
  formatDate: (date: string) => string;
};

const HEIGHT = 210;
const PAD = { top: 34, right: 10, bottom: 28, left: 40 };
const LOOK = ["is-first", "is-second"];

/** Lines or bars over days, always from left to right, with exact values and a table. */
export default function DayChart({ title, sentence, unit, dates, series, bars, now, words, formatValue, formatTick, formatDate }: Props) {
  const { t } = useTranslation();
  const [frame, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const known = series.flatMap(({ values }) => values.filter((value) => value !== null));
  const ticks = ticksFor(bars ? [0, 1, ...known] : known);
  const bottom = ticks[0];
  const top = ticks[ticks.length - 1];
  const slot = (width - PAD.left - PAD.right) / dates.length;
  const x = (index: number) => PAD.left + slot * (index + 0.5);
  const y = (value: number) => PAD.top + (1 - (value - bottom) / (top - bottom)) * (HEIGHT - PAD.top - PAD.bottom);
  const nowAt = now ? dates.indexOf(now.date) : -1;
  const every = Math.ceil(56 / slot);
  const say = (value: number | null) => (value === null ? words.missing : formatValue(value));
  const read = (index: number) =>
    `${formatDate(dates[index])}: ${series
      .map(({ label, values }) => (series.length > 1 ? `${label} ${say(values[index])}` : say(values[index])))
      .join(", ")}`;

  function inspect(event: MouseEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / (box.width || 1)) * width;
    setActive(Math.max(0, Math.min(dates.length - 1, Math.floor((at - PAD.left) / slot))));
  }

  return (
    <figure className="chart">
      <figcaption>
        <h3>{title}</h3>
        <p>{sentence}</p>
      </figcaption>
      {series.length > 1 && (
        <ul className="chart-series">
          {series.map(({ key, label }, index) => (
            <li key={key}>
              <span className={`chart-key-mark ${LOOK[index]}`} aria-hidden="true" /> {label}
            </li>
          ))}
        </ul>
      )}
      <div ref={frame}>
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={`${title}. ${sentence}`}
          tabIndex={0}
          onPointerMove={inspect}
          onPointerDown={inspect}
          onPointerLeave={(event) => event.pointerType !== "touch" && setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            const next = stepOf(event.key, active ?? Math.max(0, nowAt) - 1, dates.length);
            if (next === undefined) return;
            event.preventDefault();
            setActive(next);
          }}
        >
          <text x={0} y={14}>
            {unit}
          </text>
          {ticks.map((tick) => (
            <g key={tick}>
              <line className="chart-grid" x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
              <text x={PAD.left - 8} y={y(tick) + 5} textAnchor="end">
                {formatTick(tick)}
              </text>
            </g>
          ))}
          {nowAt > 0 && (
            <g>
              <line className="chart-now" x1={x(nowAt) - slot / 2} x2={x(nowAt) - slot / 2} y1={PAD.top - 8} y2={HEIGHT - PAD.bottom} />
              <text x={x(nowAt) - slot / 2 + 6} y={PAD.top - 8}>
                {now!.label}
              </text>
            </g>
          )}
          {dates.map(
            (date, index) =>
              index % every === 0 && (
                <text key={date} x={x(index)} y={HEIGHT - 6} textAnchor="middle">
                  {formatDate(date)}
                </text>
              ),
          )}
          {active !== null && (
            <line className="chart-cursor" x1={x(active)} x2={x(active)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
          )}
          {bars
            ? series[0].values.map((value, index) => {
                if (!value) return null;
                const wide = Math.min(24, slot - 2);
                const high = y(0) - y(value);
                const round = Math.min(4, high, wide / 2);
                return (
                  <path
                    key={dates[index]}
                    className={index === active ? "chart-bar chart-active" : "chart-bar"}
                    d={`M${x(index) - wide / 2} ${y(0)}v${round - high}q0 ${-round} ${round} ${-round}h${wide - 2 * round}q${round} 0 ${round} ${round}v${high - round}z`}
                  />
                );
              })
            : series.map(({ key, values }, look) => (
                <g key={key}>
                  <path
                    className={`chart-line ${LOOK[look]}`}
                    d={values
                      .map((value, i) => (value === null ? "" : `${i > 0 && values[i - 1] !== null ? "L" : "M"}${x(i)} ${y(value)}`))
                      .join("")}
                  />
                  {values.map((value, index) => {
                    if (value === null) return null;
                    const className = `chart-mark ${LOOK[look]} ${index === active ? "chart-active" : ""}`;
                    return look === 0 ? (
                      <circle key={dates[index]} className={className} cx={x(index)} cy={y(value)} r="5" />
                    ) : (
                      <rect key={dates[index]} className={className} x={x(index) - 4.5} y={y(value) - 4.5} width="9" height="9" />
                    );
                  })}
                </g>
              ))}
        </svg>
      </div>
      <p className="chart-value" aria-live="polite">
        {active !== null && read(active)}
      </p>
      <details>
        <summary>{t("showTable")}</summary>
        <Table
          caption={`${title}, ${unit}`}
          hideCaption
          columns={[
            { key: "date-of-row", label: words.day, cell: (index: number) => formatDate(dates[index]) },
            ...series.map(({ key, label, values }) => ({ key, label, numeric: true, cell: (index: number) => say(values[index]) })),
          ]}
          rows={dates.map((_, index) => index)}
          rowKey={(index) => dates[index]}
        />
      </details>
    </figure>
  );
}
