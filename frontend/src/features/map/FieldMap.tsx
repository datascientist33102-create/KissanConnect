import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Notice } from "../../components/ui";
import { boundsOf, toRing, type Corner } from "./geometry";
import "./map.css";

export type MapField = { id: string; name: string; corners: Corner[] };
export type MapHandle = { centre: () => Corner; flyTo: (corner: Corner) => void };
type Props = {
  label: string;
  fields?: MapField[];
  corners?: Corner[];
  onCorners?: (change: (corners: Corner[]) => Corner[]) => void;
  onSelect?: (id: string) => void;
  onReady?: (handle: MapHandle) => void;
  start: Corner;
};

maplibregl.setWorkerUrl(workerUrl);

const NO_FIELDS: MapField[] = [];
const NO_CORNERS: Corner[] = [];
const STREETS = "https://tiles.openfreemap.org/styles/liberty";
const SATELLITE: StyleSpecification = {
  version: 8,
  sources: {
    satellite: {
      type: "raster",
      tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg"],
      tileSize: 256,
      maxzoom: 14,
      attribution:
        '<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',
    },
  },
  layers: [{ id: "satellite", type: "raster", source: "satellite" }],
};

const polygon = (corners: Corner[], id = "") => ({
  type: "Feature" as const,
  properties: { id },
  geometry: { type: "Polygon" as const, coordinates: [toRing(corners)] },
});

export default function FieldMap(props: Props) {
  const { t } = useTranslation("farm");
  const { label, fields = NO_FIELDS, corners = NO_CORNERS } = props;
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map>(null);
  const latest = useRef(props);
  const drawn = useRef(false);
  const [view, setView] = useState<"satellite" | "streets">("satellite");
  const [ready, setReady] = useState(0); // counts style loads; layers are added after each
  const [failed, setFailed] = useState(false);
  const editable = Boolean(props.onCorners);

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    let instance: maplibregl.Map;
    const first = latest.current;
    const known = [...(first.fields ?? []).flatMap((field) => field.corners), ...(first.corners ?? [])];
    try {
      instance = new maplibregl.Map({
        container: container.current!,
        style: SATELLITE,
        center: first.start,
        zoom: 12,
        maxZoom: 19,
        ...(known.length > 0 && {
          bounds: boundsOf(known),
          fitBoundsOptions: { padding: 50, maxZoom: 16 },
        }),
        // A map that is only for looking must not trap the page's scrolling.
        cooperativeGestures: !first.onCorners,
        attributionControl: { compact: false },
        locale: {
          "CooperativeGesturesHandler.WindowsHelpText": t("map.ctrl"),
          "CooperativeGesturesHandler.MobileHelpText": t("map.touch"),
        },
      });
    } catch {
      setFailed(true); // for example, no WebGL
      return undefined;
    }
    map.current = instance;
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    // MapLibre skips the first size change, which often comes while the page is still loading.
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(container.current!);
    instance.on("style.load", () => setReady((count) => count + 1));
    instance.on("click", (event) => {
      const { onCorners, onSelect } = latest.current;
      if (onCorners) onCorners((now) => [...now, [event.lngLat.lng, event.lngLat.lat]]);
      else if (onSelect && instance.getLayer("fields-fill")) {
        const [hit] = instance.queryRenderedFeatures(event.point, { layers: ["fields-fill"] });
        if (hit) onSelect(String(hit.properties.id));
      }
    });
    first.onReady?.({
      centre: () => instance.getCenter().toArray(),
      flyTo: (corner) => instance.easeTo({ center: corner, zoom: Math.max(instance.getZoom(), 16) }),
    });
    return () => {
      resize.disconnect();
      map.current = null;
      instance.remove();
    };
    // The map is created once. Later changes reach it through the effects below.
  }, []);

  useEffect(() => {
    if (!drawn.current && view === "satellite") return;
    drawn.current = true;
    map.current?.setStyle(view === "satellite" ? SATELLITE : STREETS);
  }, [view]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const data = {
      type: "FeatureCollection" as const,
      features: [
        ...fields.map((field) => polygon(field.corners, field.id)),
        ...(corners.length > 1 ? [polygon(corners)] : []),
      ],
    };
    const source = instance.getSource<GeoJSONSource>("fields");
    if (source) {
      source.setData(data);
      return;
    }
    instance.addSource("fields", { type: "geojson", data });
    instance.addLayer({
      id: "fields-fill",
      type: "fill",
      source: "fields",
      paint: { "fill-color": "#e8a020", "fill-opacity": 0.28 },
    });
    instance.addLayer({
      id: "fields-line",
      type: "line",
      source: "fields",
      paint: { "line-color": "#ffffff", "line-width": 3 },
    });
  }, [corners, fields, ready]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !editable) return undefined;
    const markers = corners.map((corner, index) => {
      const element = document.createElement("div");
      element.className = "map-corner";
      element.textContent = String(index + 1);
      element.title = t("map.corner", { number: index + 1 });
      const marker = new maplibregl.Marker({ element, draggable: true }).setLngLat(corner);
      marker.on("dragend", () => {
        const { lng, lat } = marker.getLngLat();
        latest.current.onCorners?.((now) => now.map((old, i) => (i === index ? [lng, lat] : old)));
      });
      return marker.addTo(instance);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [corners, editable, t]);

  if (failed) return <Notice kind="warning">{t("map.failed")}</Notice>;
  return (
    <div className="field-map">
      <div className="map-switch" role="group">
        {(["satellite", "streets"] as const).map((name) => (
          <button key={name} type="button" aria-pressed={view === name} onClick={() => setView(name)}>
            {t(`map.${name}`)}
          </button>
        ))}
      </div>
      <div className="map-frame">
        <div ref={container} className="map-canvas" role="region" aria-label={label} dir="ltr" />
        {editable && <span className="map-crosshair" aria-hidden="true" />}
      </div>
      {view === "satellite" && <p className="source">{t("map.satelliteNote")}</p>}
    </div>
  );
}
