import { useMemo, type MouseEvent } from "react";
import "../../components/charts/charts.css";
import { stepOf, useWidth } from "../../components/charts/scale";
import type { Generation, HeatDay, Part } from "./useCotton";

type Props = {
  /** The full text alternative. */
  label: string;
  unit: string;
  days: HeatDay[];
  generations: Generation[];
  active: number;
  onActive: (index: number) => void;
  /** The last measured day. A line after it marks today. */
  now?: { index: number; label: string };
  formatDate: (date: string) => string;
  formatNumber: (value: number) => string;
};

const HEIGHT = 400;
const PAD = { top: 38, right: 18, bottom: 32, left: 48 };
const MONTH = 30;

/** Neighbouring days of the same kind. Each run starts at the day before, so the line has no holes. */
function runsOf(days: HeatDay[]) {
  const runs: { part: Part; from: number; to: number }[] = [];
  days.forEach(({ part }, index) => {
    const last = runs[runs.length - 1];
    if (last?.part === part) last.to = index;
    else runs.push({ part, from: Math.max(0, index - 1), to: index });
  });
  return runs;
}

/** Added heat from left to right. The lines behind it are the heat of each generation. */
export default function HeatChart({ label, unit, days, generations, active, onActive, now, formatDate, formatNumber }: Props) {
  const [frame, width] = useWidth();
  const last = days.length - 1;
  const top = Math.max(days[last].total, ...generations.map((item) => item.heatLimit)) * 1.04;
  const wide = width - PAD.left - PAD.right;
  const x = (index: number) => PAD.left + (last ? index / last : 0.5) * wide;
  const y = (value: number) => HEIGHT - PAD.bottom - (value / top) * (HEIGHT - PAD.top - PAD.bottom);
  const runs = useMemo(() => runsOf(days), [days]);
  const months = days.flatMap(({ date }, index) => (date.endsWith("-01") ? [index] : []));
  const every = Math.ceil((60 * months.length) / wide);
  const today = now && x(Math.min(last, now.index + 0.5));

  function inspect(event: MouseEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / (box.width || 1)) * width;
    const index = Math.max(0, Math.min(last, Math.round(((at - PAD.left) / wide) * last)));
    if (index !== active) onActive(index);
  }

  return (
    <div className="chart" ref={frame}>
      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        role="img"
        aria-label={label}
        tabIndex={0}
        onPointerMove={inspect}
        onPointerDown={inspect}
        onKeyDown={(event) => {
          const month = event.key === "PageUp" ? MONTH : event.key === "PageDown" ? -MONTH : 0;
          const next = month ? Math.max(0, Math.min(last, active + month)) : stepOf(event.key, active, days.length);
          if (next === undefined) return;
          event.preventDefault();
          onActive(next);
        }}
      >
        <text x={0} y={14}>
          {unit}
        </text>
        {[0, ...generations.map((item) => item.heatLimit)].map((value) => (
          <g key={value}>
            <line className="chart-grid" x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} />
            <text x={PAD.left - 8} y={y(value) + 5} textAnchor="end">
              {formatNumber(value)}
            </text>
          </g>
        ))}
        {months.map(
          (index, place) =>
            place % every === 0 && (
              <text key={index} x={Math.min(x(index), width - 24)} y={HEIGHT - 8} textAnchor="middle">
                {formatDate(days[index].date)}
              </text>
            ),
        )}
        {today !== undefined && (
          <g>
            <line className="chart-now" x1={today} x2={today} y1={PAD.top - 6} y2={HEIGHT - PAD.bottom} />
            <text x={today} y={PAD.top - 11} textAnchor={today > width - 60 ? "end" : "middle"}>
              {now!.label}
            </text>
          </g>
        )}
        {runs.map(({ part, from, to }) => (
          <path
            key={`${part}-${from}`}
            className={`chart-line heat-${part}`}
            d={`M${days
              .slice(from, to + 1)
              .map(({ total }, step) => `${x(from + step).toFixed(1)} ${y(total).toFixed(1)}`)
              .join("L")}`}
          />
        ))}
        <line className="heat-cursor" x1={x(active)} x2={x(active)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
        {generations.map(({ number, date, state }) => {
          const index = date ? days.findIndex((day) => day.date === date) : -1;
          if (index < 0) return null;
          const place = { x: x(index), y: y(days[index].total) };
          return (
            <g key={number} className={`heat-mark is-${state}`} data-generation={number}>
              <circle cx={place.x} cy={place.y} r="11" />
              <text x={place.x} y={place.y + 5} textAnchor="middle">
                {number}
              </text>
            </g>
          );
        })}
        <circle className="chart-dot is-active" cx={x(active)} cy={y(days[active].total)} r="7" />
      </svg>
    </div>
  );
}
