export type Corner = [longitude: number, latitude: number];

const EARTH_RADIUS_M = 6_371_008.8;
const SQUARE_METRES_PER_ACRE = 4046.856;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Area on the globe. The server measures it again before saving. */
export function acresOf(corners: Corner[]): number {
  if (corners.length < 3) return 0;
  let total = 0;
  corners.forEach(([lon, lat], index) => {
    const [nextLon, nextLat] = corners[(index + 1) % corners.length];
    total += radians(nextLon - lon) * (2 + Math.sin(radians(lat)) + Math.sin(radians(nextLat)));
  });
  return Math.abs((total * EARTH_RADIUS_M ** 2) / 2) / SQUARE_METRES_PER_ACRE;
}

export function boundsOf(corners: Corner[]): [Corner, Corner] {
  const longitudes = corners.map((corner) => corner[0]);
  const latitudes = corners.map((corner) => corner[1]);
  return [
    [Math.min(...longitudes), Math.min(...latitudes)],
    [Math.max(...longitudes), Math.max(...latitudes)],
  ];
}

export const toRing = (corners: Corner[]) => (corners.length ? [...corners, corners[0]] : []);

/** A box around Pakistan. It only catches slips of the finger; the server knows the real border. */
const PAKISTAN = { south: 23.5, north: 37.1, west: 60.8, east: 77.9 };

/** Read a number as people type it, with a sign for degrees or with the digits of an Urdu keyboard. */
function readNumber(text: string): number {
  const plain = text
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace("\u066b", ".")
    .replace(/[°\s\u200e\u200f]/g, "");
  return /^-?\d+(\.\d+)?$/.test(plain) ? Number(plain) : NaN;
}

/**
 * A corner from typed coordinates, or null when it is not in Pakistan.
 * Google Maps copies both numbers together, so the first box may hold "30.66, 73.10".
 */
export function readCorner(latitude: string, longitude: string): Corner | null {
  const pair = longitude.trim() ? [latitude, longitude] : latitude.split(/[,،]/);
  if (pair.length !== 2) return null;
  const [lat, lon] = pair.map(readNumber);
  const inside = lat >= PAKISTAN.south && lat <= PAKISTAN.north && lon >= PAKISTAN.west && lon <= PAKISTAN.east;
  return inside ? [lon, lat] : null;
}
