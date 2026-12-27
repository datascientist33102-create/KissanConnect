import { ChevronsLeftRight } from "lucide-react";
import { useState, type CSSProperties } from "react";

/** One of the two pictures. `src` may be any address, or spread `...photo("sat-oct")` into it. */
export type ComparePicture = { src: string; srcSet?: string; alt: string; label: string };

type Props = {
  before: ComparePicture;
  after: ComparePicture;
  /** The name of the slider for screen readers, such as "Compare 31 October with 15 December". */
  label: string;
  sizes?: string;
};

/** Two pictures of the same place. Drag, touch or use the arrow keys to move the border. */
export function Compare({ before, after, label, sizes = "(max-width: 860px) 100vw, 50vw" }: Props) {
  const [cut, setCut] = useState(50);
  return (
    <div className="compare" style={{ "--cut": `${cut}%` } as CSSProperties}>
      {[before, after].map(({ src, srcSet, alt }) => (
        <img key={src} src={src} srcSet={srcSet} sizes={srcSet && sizes} alt={alt} loading="lazy" decoding="async" />
      ))}
      <span className="compare-label is-before" dir="auto">
        {before.label}
      </span>
      <span className="compare-label is-after" dir="auto">
        {after.label}
      </span>
      <span className="compare-grip" aria-hidden="true">
        <ChevronsLeftRight size={24} />
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={cut}
        aria-label={label}
        aria-valuetext={`${cut}%`}
        onChange={(event) => setCut(Number(event.target.value))}
      />
    </div>
  );
}
