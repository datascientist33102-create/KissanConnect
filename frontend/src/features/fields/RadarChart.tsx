import { useState, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { stepOf, ticksFor, useWidth } from "../../components/charts/scale";
import { More } from "../../components/ui/Later";
import { Table } from "../../components/ui";
import { useFormat } from "../../lib/format";
import type { RadarOrbit } from "./useRadar";
import "../../components/charts/charts.css";

const HEIGHT = 220;
const PAD = { top: 34, right: 14, bottom: 28, left: 44 };
/** At most four orbits see one field. Each has its own colour and its own mark. */
const LOOKS = ["is-first", "is-second", "is-third", "is-fourth"];
const MARKS = [
  "M-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0z",
  "M-4.5 -4.5h9v9h-9z",
  "M0 -6l6 10.5h-12z",
  "M0 -6.5l6.5 6.5l-6.5 6.5l-6.5 -6.5z",
];
const DAY = 86_400_000;

/** The change of each orbit against its own first pass. Orbits are never joined or mixed. */
export default function RadarChart({ orbits }: { orbits: RadarOrbit[] }) {
  const { t } = useTranslation(["radar", "common"]);
  const format = useFormat();
  const [frame, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);

  const nameOf = (orbit: RadarOrbit) => {
    const name = t(`pass.${orbit.direction}`);
    const alone = orbits.filter(({ direction }) => direction === orbit.direction).length === 1;
    return alone ? name : t("pass.numbered", { name, number: orbit.relativeOrbit });
  };
  /** With its sign, kept in one piece inside an Urdu sentence. */
  const signed = (value: number) => {
    const rounded = Math.round(value * 10) / 10 || 0;
    return `\u2066${rounded > 0 ? "+" : ""}${format.number(rounded, 1)}\u2069`;
  };
  const lines = orbits.slice(0, LOOKS.length).map((orbit, look) => ({
    look,
    name: nameOf(orbit),
    points: orbit.passes.map((pass) => ({ ...pass, look, name: nameOf(orbit), change: pass.vh - orbit.passes[0].vh })),
  }));
  const points = lines.flatMap((line) => line.points).sort((a, b) => a.date.localeCompare(b.date) || a.look - b.look);
  if (!points.length) return null;

  const start = Date.parse(points[0].date);
  const span = Date.parse(points[points.length - 1].date) - start || DAY;
  const ticks = ticksFor([0, ...points.map(({ change }) => change)]);
  const [bottom, top] = [ticks[0], ticks[ticks.length - 1]];
  const x = (date: string) => PAD.left + ((Date.parse(date) - start) / span) * (width - PAD.left - PAD.right);
  const y = (value: number) => PAD.top + (1 - (value - bottom) / (top - bottom)) * (HEIGHT - PAD.top - PAD.bottom);
  const steps = width < 420 ? 1 : 3;
  const days = Array.from({ length: steps + 1 }, (_, i) =>
    new Date(start + Math.round((span * i) / steps / DAY) * DAY).toISOString().slice(0, 10),
  );
  const read = (point: (typeof points)[number]) =>
    t("chart.point", { date: format.date(point.date), pass: point.name, change: signed(point.change) });
  const newest = lines.map((line) => read(line.points[line.points.length - 1])).join(" ");
  const shown = active === null ? undefined : points[active];

  function inspect(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = width / (box.width || 1);
    const [atX, atY] = [(event.clientX - box.left) * scale, (event.clientY - box.top) * scale];
    const distance = (index: number) => Math.hypot(x(points[index].date) - atX, y(points[index].change) - atY);
    setActive(points.reduce((best, _, index) => (distance(index) < distance(best) ? index : best), 0));
  }

  return (
    <figure className="chart radar-chart">
      <figcaption>
        <h3>{t("chart.title")}</h3>
        <p>{t("chart.help")}</p>
      </figcaption>
      <ul className="chart-series">
        {lines.map(({ look, name }) => (
          <li key={look}>
            <svg className="radar-key" viewBox="-8 -8 16 16" aria-hidden="true">
              <path className={`chart-mark ${LOOKS[look]}`} d={MARKS[look]} />
            </svg>
            {name}
          </li>
        ))}
      </ul>
      <div ref={frame}>
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={`${t("chart.title")}. ${newest}`}
          tabIndex={0}
          onPointerMove={inspect}
          onPointerDown={inspect}
          onPointerLeave={(event) => event.pointerType !== "touch" && setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            const next = stepOf(event.key, active ?? -1, points.length);
            if (next === undefined) return;
            event.preventDefault();
            setActive(next);
          }}
        >
          <text x={0} y={14}>
            dB
          </text>
          {ticks.map((tick) => (
            <g key={tick}>
              <line className={tick === 0 ? "chart-now" : "chart-grid"} x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
              <text x={PAD.left - 8} y={y(tick) + 5} textAnchor="end">
                {signed(tick)}
              </text>
            </g>
          ))}
          {[...new Set(days)].map((day, i, all) => (
            <text key={day} x={x(day)} y={HEIGHT - 6} textAnchor={i === 0 ? "start" : i === all.length - 1 ? "end" : "middle"}>
              {format.day(day)}
            </text>
          ))}
          {shown && <line className="chart-cursor" x1={x(shown.date)} x2={x(shown.date)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
          {lines.map(({ look, points: own }) => (
            <g key={look}>
              <path
                className={`chart-line ${LOOKS[look]}`}
                d={own.map(({ date, change }, i) => `${i ? "L" : "M"}${x(date)} ${y(change)}`).join("")}
              />
              {own.map((point) => (
                <path
                  key={point.date}
                  className={`chart-mark ${LOOKS[look]} ${point === shown ? "chart-active" : ""}`}
                  d={MARKS[look]}
                  transform={`translate(${x(point.date)} ${y(point.change)})`}
                />
              ))}
            </g>
          ))}
        </svg>
      </div>
      <p className="chart-value" aria-live="polite">
        {shown && read(shown)}
      </p>
      <More summary={t("common:showTable")}>
        <Table
          caption={t("chart.title")}
          hideCaption
          columns={[
            { key: "date", label: t("column.date"), cell: ({ pass }) => format.date(pass.date) },
            { key: "pass", label: t("column.pass"), cell: ({ orbit }) => nameOf(orbit) },
            { key: "change", label: t("column.change"), numeric: true, cell: ({ orbit, pass }) => signed(pass.vh - orbit.passes[0].vh) },
          ]}
          rows={orbits
            .flatMap((orbit) => orbit.passes.map((pass) => ({ orbit, pass })))
            .sort((a, b) => b.pass.date.localeCompare(a.pass.date))}
          rowKey={({ orbit, pass }) => `${pass.date} ${orbit.direction} ${orbit.relativeOrbit}`}
        />
      </More>
    </figure>
  );
}
