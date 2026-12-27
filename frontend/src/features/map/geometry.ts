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
