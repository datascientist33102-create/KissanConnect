import { useId, useState, type MouseEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Table } from "./ui/Table";
import "./LineChart.css";

export type ChartPoint = { date: string; value: number };
export type ChartBand = { date: string; low: number; high: number };

type Props = {
  points: ChartPoint[];
  band?: ChartBand[];
  /** A smoothed line to draw instead of joining the points. It breaks where the value is null. */
  curve?: { date: string; value: number | null }[];
  label: string; // the full text alternative
  formatValue: (value: number) => string;
  formatDate: (date: string) => string;
  domain?: [number, number];
  /** A dashed line at one value, such as where the Warning level starts. */
  mark?: { value: number; label: string };
  /** Adds "Show as a table" below the chart, with these words as column heads. */
  table?: { date: string; value: string };
  /** Touching a day, or Enter on the day under the cursor, chooses it. */
  onPick?: (date: string) => void;
  /** The chosen day. It stays marked, and its value stays below the chart. */
  picked?: string;
};

const WIDTH = 640;
const HEIGHT = 240;
const PAD = { top: 16, right: 16, bottom: 30, left: 64 };

/** One series over time, drawn left to right in both languages, with pointer and key inspection. */
export default function LineChart({ points, band = [], curve, label, formatValue, formatDate, domain, mark, table, onPick, picked }: Props) {
  const { t, i18n } = useTranslation();
  const [active, setActive] = useState<number | null>(null);
  const clip = useId();
  const time = (date: string) => Date.parse(date);
  const times = [...points, ...band].map((item) => time(item.date));
  const start = Math.min(...times);
  const span = Math.max(...times) - start || 1;
  const values = [...points.map((point) => point.value), ...band.flatMap((item) => [item.low, item.high]), ...(mark ? [mark.value] : [])];
  const low = domain?.[0] ?? Math.min(...values);
  const high = domain?.[1] ?? Math.max(...values);
  const margin = domain ? 0 : (high - low || Math.abs(high) || 1) * 0.12;
  const bottom = low - margin;
  const top = high + margin;
  const x = (date: string) => PAD.left + ((time(date) - start) / span) * (WIDTH - PAD.left - PAD.right);
  const y = (value: number) =>
    PAD.top + (1 - (value - bottom) / (top - bottom || 1)) * (HEIGHT - PAD.top - PAD.bottom);
  const ticks = [0, 0.5, 1].map((part) => bottom + (top - bottom) * part);
  const line = curve ?? points;
  const path = line
    .map(({ date, value }, i) => {
      if (value === null) return "";
      const joined = i > 0 && line[i - 1].value !== null;
      return `${joined ? "L" : "M"}${x(date)} ${y(value)}`;
    })
    .join("");
  const area = band.length
    ? `M${band.map((b) => `${x(b.date)} ${y(b.high)}`).join("L")}L${[...band]
        .reverse()
        .map((b) => `${x(b.date)} ${y(b.low)}`)
        .join("L")}Z`
    : "";

  function nearest(event: MouseEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / (box.width || 1)) * WIDTH;
    const distance = (index: number) => Math.abs(x(points[index].date) - at);
    return points.reduce((best, _, index) => (distance(index) < distance(best) ? index : best), 0);
  }
  const inspect = (event: PointerEvent<SVGSVGElement>) => setActive(nearest(event));

  const chosen = points.findIndex(({ date }) => date === picked);
  const shown = points[active ?? chosen];
  return (
    <figure className={onPick ? "line-chart can-pick" : "line-chart"} dir="ltr">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={label}
        tabIndex={0}
        onPointerMove={inspect}
        onPointerDown={inspect}
        // A finger that was lifted has read nothing yet, so its value stays.
        onPointerLeave={(event) => event.pointerType !== "touch" && setActive(null)}
        onClick={(event) => onPick?.(points[nearest(event)].date)}
        onBlur={() => setActive(null)}
        onKeyDown={(event) => {
          if (onPick && shown && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            onPick(shown.date);
          }
          const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (!step) return;
          event.preventDefault();
          setActive((now) =>
            now === null && chosen < 0
              ? points.length - 1
              : Math.max(0, Math.min(points.length - 1, (now ?? chosen) + step)),
          );
        }}
      >
        <clipPath id={clip}>
          <rect className="line-chart-wipe" width={WIDTH} height={HEIGHT} />
        </clipPath>
        {ticks.map((tick) => (
          <g key={tick}>
            <line className="line-chart-grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} />
            <text x={PAD.left - 8} y={y(tick) + 5} textAnchor="end">
              {formatValue(tick)}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={HEIGHT - 6}>
          {formatDate(new Date(start).toISOString().slice(0, 10))}
        </text>
        <text x={WIDTH - PAD.right} y={HEIGHT - 6} textAnchor="end">
          {formatDate(new Date(start + span).toISOString().slice(0, 10))}
        </text>
        {mark && (
          <g>
            <line className="line-chart-mark" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(mark.value)} y2={y(mark.value)} />
            <text className="line-chart-mark-label" x={PAD.left + 6} y={y(mark.value) - 7}>
              {mark.label}
            </text>
          </g>
        )}
        <g clipPath={`url(#${clip})`}>
          {area && <path className="line-chart-band" d={area} />}
          <path className="line-chart-line" d={path} />
          {points.map((point) => (
            <circle key={point.date} cx={x(point.date)} cy={y(point.value)} r="5" />
          ))}
        </g>
        {shown && (
          <g>
            <line className="line-chart-cursor" x1={x(shown.date)} x2={x(shown.date)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
            <circle className="line-chart-active" cx={x(shown.date)} cy={y(shown.value)} r="7" />
          </g>
        )}
      </svg>
      <p className="line-chart-value" aria-live="polite">
        {shown ? `${formatDate(shown.date)}: ${formatValue(shown.value)}` : "\u00a0"}
      </p>
      {table && (
        <details dir={i18n.dir()}>
          <summary>{t("showTable")}</summary>
          <Table
            caption={label}
            hideCaption
            columns={[
              { key: "date", label: table.date, cell: (point) => formatDate(point.date) },
              { key: "value", label: table.value, numeric: true, cell: (point) => formatValue(point.value) },
            ]}
            rows={points}
            rowKey={(point) => point.date}
          />
        </details>
      )}
    </figure>
  );
}
