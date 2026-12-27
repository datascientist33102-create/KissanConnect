/** The approved photos in public/photos: the width of the small and large file, and the shape. */
const PHOTOS = {
  hero: { small: 800, large: 1600, ratio: 16 / 9 }, // wheat field at sunrise
  ears: { small: 480, large: 1024, ratio: 3 / 2 }, // ears of wheat
  green: { small: 480, large: 1024, ratio: 16 / 9 }, // green wheat field
  sunrise: { small: 480, large: 960, ratio: 3 / 2 }, // open field and sky
  cotton: { small: 480, large: 1024, ratio: 3 / 2 }, // open cotton boll
  rice: { small: 480, large: 1024, ratio: 3 / 2 }, // rice plants
  "sat-oct": { small: 480, large: 960, ratio: 1 }, // satellite, farmland near Sahiwal, 31 October 2026
  "sat-dec": { small: 480, large: 960, ratio: 1 }, // the same land, 15 December 2026
} as const;

export type PhotoName = keyof typeof PHOTOS;

/** What an <img> needs to show one of our photos in the size that fits the screen. */
export function photo(name: PhotoName) {
  const { small, large, ratio } = PHOTOS[name];
  return {
    src: `/photos/${name}-large.webp`,
    srcSet: `/photos/${name}-small.webp ${small}w, /photos/${name}-large.webp ${large}w`,
    width: large,
    height: Math.round(large / ratio),
  };
}
