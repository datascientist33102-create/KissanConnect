import type { ReactNode } from "react";
import { photo, type PhotoName } from "./photos";

type Props = {
  name: PhotoName;
  /** What the picture shows. Leave it empty when the text beside it says the same. */
  alt: string;
  /** How wide the photo is shown, as in <img sizes>. The browser picks the file from it. */
  sizes?: string;
  /** Width divided by height of the frame. The photo is cropped to fit. */
  ratio?: number;
  caption?: ReactNode;
  /** Only for the large photo at the top of a page: load it first instead of on scroll. */
  eager?: boolean;
  className?: string;
};

/** A photo with rounded corners and an optional line of text below it. */
export function PhotoFigure({ name, alt, sizes = "(max-width: 860px) 100vw, 50vw", ratio, caption, eager, className = "" }: Props) {
  return (
    <figure className={`photo ${className}`}>
      <div className="photo-frame" style={ratio ? { aspectRatio: ratio } : undefined}>
        <img
          {...photo(name)}
          sizes={sizes}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          decoding="async"
        />
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
