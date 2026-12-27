import { useCallback, useState } from "react";

/** Round numbers that cover all values, for the lines behind a chart. */
export function ticksFor(values: number[], most = 5): number[] {
  if (!values.length) return [0, 1];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const rough = (high - low || Math.abs(high) || 1) / (most - 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((size) => size * power >= rough)! * power;
  const first = Math.floor(low / step);
  const last = Math.max(Math.ceil(high / step), first + 1);
  return Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toFixed(6)));
}

/** The width of an element in pixels, so that the letters in a chart keep their size on a phone. */
export function useWidth(start = 600) {
  const [width, setWidth] = useState(start);
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const now = Math.round(entry.contentRect.width);
      if (now) setWidth(Math.max(240, now));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** The next index after an arrow key, or undefined for any other key. */
export function stepOf(key: string, now: number, count: number) {
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  const step = key === "ArrowRight" || key === "ArrowUp" ? 1 : key === "ArrowLeft" || key === "ArrowDown" ? -1 : 0;
  return step ? Math.max(0, Math.min(count - 1, now + step)) : undefined;
}
