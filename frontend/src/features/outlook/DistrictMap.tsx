import { memo, useId, useMemo, useState, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { drawDistricts, MAP_WIDTH, type Shape } from "./outline";
import type { DistrictValue, NoValue } from "./usePublicOutlook";
import { useWords } from "./words";
import "./outlook.css";

const LEVELS = ["alert", "warning", "watch", "low"] as const;
const REASONS: NoValue[] = ["no_calendar", "no_weather", "not_ready", "not_sown"];
type Path = { id: string; d: string };

/** Drawn again only when a value changes, not on every move of the pointer. */
const Districts = memo(function Districts({ paths, values, stripes }: { paths: Path[]; values: Map<string, DistrictValue>; stripes: string }) {
  return paths.map(({ id, d }) => {
    const level = values.get(id)?.level;
    return <path key={id} d={d} data-id={id} className={`map-${level ?? "none"}`} fill={level ? undefined : `url(#${stripes})`} />;
  });
});

type Props = {
  shapes: Shape[];
  values: Map<string, DistrictValue>;
  label: string;
  nameOf: (id: string) => string;
  selected: string;
  onSelect: (id: string) => void;
  /** Another day is on its way and the map still shows the last one. */
  waiting?: boolean;
};

/** The map answers to touch and mouse. The list and the table beside it hold the same for the keyboard. */
export default function DistrictMap({ shapes, values, label, nameOf, selected, onSelect, waiting }: Props) {
  const words = useWords();
  const stripes = useId();
  const drawing = useMemo(() => drawDistricts(shapes), [shapes]);
  const [tip, setTip] = useState<{ id: string; left: number; top: number }>();
  const chosen = drawing.paths.find(({ id }) => id === selected);
  const idAt = (target: EventTarget) => (target as Element).getAttribute("data-id");

  function point(event: PointerEvent<SVGSVGElement>) {
    const id = idAt(event.target);
    const box = event.currentTarget.getBoundingClientRect();
    const left = Math.max(80, Math.min(box.width - 80, event.clientX - box.left));
    setTip(id ? { id, left, top: event.clientY - box.top } : undefined);
  }

  return (
    <div className={waiting ? "district-map is-waiting" : "district-map"} aria-busy={waiting}>
      <svg
        viewBox={`-2 -2 ${MAP_WIDTH + 4} ${drawing.height + 4}`}
        role="img"
        aria-label={label}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => setTip(undefined)}
        onClick={(event) => {
          const id = idAt(event.target);
          if (id) onSelect(id);
        }}
      >
        <pattern id={stripes} className="map-stripes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" />
          <line x1="0" x2="0" y1="0" y2="8" />
        </pattern>
        <Districts paths={drawing.paths} values={values} stripes={stripes} />
        {chosen && <path d={chosen.d} className="map-selected" />}
      </svg>
      {tip && !waiting && (
        <span className="map-tip" style={{ left: tip.left, top: tip.top }} dir="auto" aria-hidden="true">
          {nameOf(tip.id)}: {words.level(values.get(tip.id))}
        </span>
      )}
    </div>
  );
}

/** What the colours mean, with the number of districts of each. */
export function MapKey({ districts }: { districts: DistrictValue[] }) {
  const { t } = useTranslation("forecast");
  const lines = [
    ...LEVELS.map((level) => ({
      key: level as string,
      look: `level-${level}`,
      text: t(`key.${level}`),
      n: districts.filter((item) => item.level === level).length,
    })),
    ...REASONS.map((reason) => ({
      key: reason as string,
      look: "level-none",
      text: t(`none.${reason}`),
      n: districts.filter((item) => !item.level && (item.reason ?? "not_ready") === reason).length,
    })).filter(({ n }) => n > 0),
  ];
  return (
    <ul className="map-key" aria-label={t("key.label")}>
      {lines.map(({ key, look, text, n }) => (
        <li key={key}>
          <span className={`level ${look}`}>{t("key.line", { text, n })}</span>
        </li>
      ))}
    </ul>
  );
}
