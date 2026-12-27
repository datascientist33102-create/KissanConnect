import { Crosshair, Footprints, RotateCcw, Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Notice } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { acresOf, type Corner } from "./geometry";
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

export default function BoundaryEditor({ corners, onChange, start }: Props) {
  const { t } = useTranslation("farm");
  const format = useFormat();
  const map = useRef<MapHandle>(null);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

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
    <div>
      <LazyFieldMap
        label={t("map.draw")}
        corners={corners}
        onCorners={onChange}
        start={start}
        onReady={(handle) => {
          map.current = handle;
        }}
      />
      <div className="draw-tools">
        <Button look="soft" onClick={() => map.current && onChange((now) => [...now, map.current!.centre()])}>
          <Crosshair size={18} aria-hidden="true" /> {t("map.center")}
        </Button>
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
