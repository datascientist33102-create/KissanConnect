import "./FieldMosaic.css";

// Canal-colony fields from above: a grid of parcels, one canal, one road.
const COLUMNS = 7;
const ROWS = 6;
const SIZE = 80;
// Illustrative crop-vigour classes 0 (weak) to 4 (strong). Not real data.
const VIGOUR = [
  [4, 3, 4, 2, 3, 4, 4],
  [3, 4, 4, 3, 1, 3, 4],
  [4, 4, 3, 1, 0, 2, 3],
  [2, 3, 4, 3, 1, 3, 4],
  [4, 4, 2, 4, 3, 4, 3],
  [3, 4, 4, 4, 4, 2, 4],
];

export default function FieldMosaic({ className = "" }: { className?: string }) {
  const width = COLUMNS * SIZE;
  const height = ROWS * SIZE;
  return (
    <svg
      className={`mosaic ${className}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <pattern id="mosaic-rows" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 4H8" />
        </pattern>
        <pattern id="mosaic-columns" width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M4 0V8" />
        </pattern>
      </defs>
      <g transform={`rotate(-14 ${width / 2} ${height / 2}) scale(1.35) translate(-72 -62)`}>
        {VIGOUR.flatMap((row, y) =>
          row.map((vigour, x) => (
            <g key={`${x}-${y}`} className="mosaic-parcel" style={{ animationDelay: `${(x + y) * 45}ms` }}>
              <rect
                className={`vigour-${vigour}`}
                x={x * SIZE + 2}
                y={y * SIZE + 2}
                width={SIZE - 4}
                height={SIZE - 4}
              />
              <rect
                className="mosaic-furrows"
                fill={`url(#mosaic-${(x * 3 + y) % 2 ? "rows" : "columns"})`}
                x={x * SIZE + 2}
                y={y * SIZE + 2}
                width={SIZE - 4}
                height={SIZE - 4}
              />
            </g>
          )),
        )}
        <path className="mosaic-canal" d={`M${SIZE * 2} -40V${height + 40}`} />
        <path className="mosaic-road" d={`M-40 ${SIZE * 4}H${width + 40}`} />
        <rect
          className="mosaic-focus"
          x={SIZE * 3 + 2}
          y={SIZE * 2 + 2}
          width={SIZE * 2 - 4}
          height={SIZE - 4}
        />
      </g>
      <rect className="mosaic-scan" width="90" height={height} />
    </svg>
  );
}
