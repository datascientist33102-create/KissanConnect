import { Crosshair, Footprints, RotateCcw, Undo2, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, Notice, TextField } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { acresOf, readCorner, type Corner } from "./geometry";
import type { MapHandle } from "./FieldMap";
import LazyFieldMap from "./LazyFieldMap";

// A corner that is wrong by more than this would spoil a small field.
const WORST_ACCURACY_M = 30;

type Props = {
  corners: Corner[];
  onChange: (change: (corners: Corner[]) => Corner[]) => void;
  start: Corner;
};
type Message = { text: string; kind: "info" | "warning" };

/** Works without the map, so also with a weak connection. */
function TypedCorners({ corners, onChange }: Omit<Props, "start">) {
  const { t } = useTranslation("farm");
  const first = useRef<HTMLDivElement>(null);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [wrong, setWrong] = useState(false);

  function add() {
    const corner = readCorner(latitude, longitude);
    setWrong(!corner);
    if (!corner) return;
    onChange((now) => [...now, corner]);
    setLatitude("");
    setLongitude("");
    first.current?.querySelector("input")?.focus();
  }
  const props = {
    dir: "ltr",
    inputMode: "decimal",
    autoComplete: "off",
    // Enter adds the corner. It must not send the whole form.
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      add();
    },
  } as const;

  return (
    <div className="typed-corners">
      <p>{t("typed.example")}</p>
      <div className="form-grid" ref={first}>
        <TextField
          {...props}
          label={t("typed.latitude")}
          value={latitude}
          onChange={(event) => setLatitude(event.target.value)}
        />
        <TextField
          {...props}
          label={t("typed.longitude")}
          value={longitude}
          onChange={(event) => setLongitude(event.target.value)}
        />
      </div>
      {wrong && <Notice kind="error">{t("typed.wrong")}</Notice>}
      <div>
        <Button onClick={add}>{t("typed.add")}</Button>
      </div>
      {corners.length > 0 && (
        <ol className="plain-list">
          {corners.map(([lon, lat], index) => (
            <li key={`${index}-${lon}-${lat}`}>
              <span>
                {t("map.corner", { number: index + 1 })}:{" "}
                <bdi dir="ltr">
                  {lat.toFixed(5)}, {lon.toFixed(5)}
                </bdi>
              </span>
              <Button
                look="soft"
                aria-label={t("typed.remove", { number: index + 1 })}
                onClick={() => onChange((now) => now.filter((_, i) => i !== index))}
              >
                <X size={18} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Mark a field by tapping the map, by walking around it, or by typing coordinates. */
export default function BoundaryEditor({ corners, onChange, start }: Props) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  const map = useRef<MapHandle>(null);
  const [way, setWay] = useState<"draw" | "type">("draw");
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  function choose(next: typeof way) {
    if (next === "type") map.current = null; // the map leaves the page
    setWay(next);
  }

  function addWhereIStand() {
    setMessage(null);
    const unavailable = () => {
      setLocating(false);
      setMessage({ text: t("map.noLocation"), kind: "warning" });
    };
    if (!navigator.geolocation) {
      unavailable();
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        const corner: Corner = [coords.longitude, coords.latitude];
        const value = Math.round(coords.accuracy);
        map.current?.flyTo(corner);
        if (coords.accuracy > WORST_ACCURACY_M) {
          setMessage({ text: t("map.poor", { value }), kind: "warning" });
          return;
        }
        onChange((now) => [...now, corner]);
        setMessage({ text: t("map.accuracy", { value }), kind: "info" });
      },
      unavailable,
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  }

  return (
    <div className="boundary-editor">
      <div className="actions" role="group" aria-label={t("typed.ways")}>
        {(["draw", "type"] as const).map((name) => (
          <Button key={name} look="soft" aria-pressed={way === name} onClick={() => choose(name)}>
            {t(`typed.way.${name}`)}
          </Button>
        ))}
      </div>
      {way === "draw" ? (
        <>
          <p>{t("typed.tap")}</p>
          <LazyFieldMap
            label={t("map.draw")}
            corners={corners}
            onCorners={onChange}
            start={start}
            onReady={(handle) => {
              map.current = handle;
            }}
          />
        </>
      ) : (
        <TypedCorners corners={corners} onChange={onChange} />
      )}
      <div className="draw-tools">
        {way === "draw" && (
          <Button look="soft" onClick={() => map.current && onChange((now) => [...now, map.current!.centre()])}>
            <Crosshair size={18} aria-hidden="true" /> {t("map.center")}
          </Button>
        )}
        <Button look="soft" busy={locating} onClick={addWhereIStand}>
          <Footprints size={18} aria-hidden="true" /> {t(locating ? "map.locating" : "map.walk")}
        </Button>
        <Button look="soft" disabled={!corners.length} onClick={() => onChange((now) => now.slice(0, -1))}>
          <Undo2 size={18} aria-hidden="true" /> {t("map.undo")}
        </Button>
        <Button look="soft" disabled={!corners.length} onClick={() => onChange(() => [])}>
          <RotateCcw size={18} aria-hidden="true" /> {t("map.clear")}
        </Button>
      </div>
      <p className="draw-status" role="status">
        {t("map.corners", { count: corners.length })}
        {corners.length > 2 && ` · ${t("map.area", { value: format.number(acresOf(corners), 1) })}`}
      </p>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
    </div>
  );
}
