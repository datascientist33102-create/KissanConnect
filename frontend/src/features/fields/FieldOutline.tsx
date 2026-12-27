import { boundsOf, type Corner } from "../map/geometry";

/** The shape of a field, drawn small. It needs no map, so it also works without a connection. */
export default function FieldOutline({ corners }: { corners: Corner[] }) {
  const [[west, south], [east, north]] = boundsOf(corners);
  const squeeze = Math.cos((((north + south) / 2) * Math.PI) / 180);
  const width = (east - west) * squeeze;
  const height = north - south;
  const scale = 60 / (Math.max(width / 1.4, height) || 1);
  const points = corners.map(
    ([lon, lat]) =>
      `${(52 + ((lon - west) * squeeze - width / 2) * scale).toFixed(1)},${(39 + (north - lat - height / 2) * scale).toFixed(1)}`,
  );
  return (
    <svg className="field-outline" viewBox="0 0 104 78" aria-hidden="true">
      <polygon points={points.join(" ")} />
    </svg>
  );
}
