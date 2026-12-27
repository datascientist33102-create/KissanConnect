import { useMemo, type MouseEvent } from "react";
import { stepOf, ticksFor, useWidth } from "./scale";
import "./charts.css";

export type Dot = { id: string; name: string; x: number; y: number };
type Props = {
  /** The full text alternative. */
  label: string;
  dots: Dot[];
  active: string | undefined;
  onActive: (id: string) => void;
  xLabel: string;
  yLabel: string;
  formatTick: (value: number) => string;
};

const HEIGHT = 400;
const PAD = { top: 38, right: 18, bottom: 54, left: 40 };

/** One dot per place. Names are written only where they do not cover each other. */
export default function ScatterChart({ label, dots, active, onActive, xLabel, yLabel, formatTick }: Props) {
  const [frame, width] = useWidth();
  // From left to right, so that the arrow keys walk through the picture.
  const placed = useMemo(() => {
    const xTicks = ticksFor(dots.map((dot) => dot.x));
    const yTicks = ticksFor(dots.map((dot) => dot.y));
    const part = (value: number, ticks: number[]) => (value - ticks[0]) / (ticks[ticks.length - 1] - ticks[0]);
    const x = (value: number) => PAD.left + part(value, xTicks) * (width - PAD.left - PAD.right);
    const y = (value: number) => HEIGHT - PAD.bottom - part(value, yTicks) * (HEIGHT - PAD.top - PAD.bottom);
    const items = [...dots].sort((a, b) => a.x - b.x || a.y - b.y).map((dot) => ({ ...dot, left: x(dot.x), top: y(dot.y) }));
    return { xTicks, yTicks, x, y, items };
  }, [dots, width]);
  const { xTicks, yTicks, x, y, items } = placed;
  const at = items.findIndex(({ id }) => id === active);

  const named = useMemo(() => {
    const taken: { left: number; top: number; half: number }[] = [];
    const chosen = items.filter(({ id }) => id === active);
    return [...chosen, ...items].filter((dot, index) => {
      if (index >= chosen.length && dot.id === active) return false;
      const half = dot.name.length * 4 + 6;
      const top = dot.top - 19;
      const covered =
        dot.left - half < 0 ||
        dot.left + half > width ||
        taken.some((other) => Math.abs(other.left - dot.left) < other.half + half && Math.abs(other.top - top) < 20) ||
        items.some(({ id, left, top: spot }) => id !== dot.id && Math.abs(left - dot.left) < half + 7 && Math.abs(spot - top) < 15);
      if (covered && dot.id !== active) return false;
      taken.push({ left: dot.left, top, half });
      return true;
    });
  }, [items, active, width]);

  function inspect(event: MouseEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = width / (box.width || 1);
    const left = (event.clientX - box.left) * scale;
    const top = (event.clientY - box.top) * scale;
    const far = (dot: (typeof items)[number]) => Math.hypot(dot.left - left, dot.top - top);
    const nearest = items.reduce((best, dot) => (far(dot) < far(best) ? dot : best));
    if (nearest.id !== active && far(nearest) < 40) onActive(nearest.id);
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
          const next = stepOf(event.key, at, items.length);
          if (next === undefined) return;
          event.preventDefault();
          onActive(items[next].id);
        }}
      >
        <text x={0} y={14}>
          {yLabel}
        </text>
        <text x={width} y={HEIGHT - 6} textAnchor="end">
          {xLabel}
        </text>
        {yTicks.map((tick) => (
          <g key={tick}>
            <line className="chart-grid" x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
            <text x={PAD.left - 8} y={y(tick) + 5} textAnchor="end">
              {formatTick(tick)}
            </text>
          </g>
        ))}
        {xTicks.map((tick) => (
          <text key={tick} x={x(tick)} y={HEIGHT - PAD.bottom + 22} textAnchor="middle">
            {formatTick(tick)}
          </text>
        ))}
        {items.map(({ id, left, top }) => id !== active && <circle key={id} className="chart-dot" cx={left} cy={top} r="6.5" />)}
        {named.map(({ id, name, left, top }) => {
          const half = name.length * 4 + 6;
          const middle = Math.max(half, Math.min(width - half, left));
          return (
            <text key={id} className={id === active ? "chart-strong" : undefined} x={middle} y={top - 14} textAnchor="middle">
              {name}
            </text>
          );
        })}
        {at >= 0 && <circle className="chart-dot is-active" cx={items[at].left} cy={items[at].top} r="9" />}
      </svg>
    </div>
  );
}
