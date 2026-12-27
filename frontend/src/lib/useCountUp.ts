import { useEffect, useRef, useState } from "react";

/** Moves a shown number to its new value. It jumps straight there under reduced motion. */
export function useCountUp(target: number, duration = 450): number {
  const [shown, setShown] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const begin = performance.now();
    const step = (now: number) => {
      const progress = still ? 1 : Math.min(1, (now - begin) / duration);
      current.current = progress === 1 ? target : from + (target - from) * (1 - (1 - progress) ** 3);
      setShown(current.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [duration, target]);
  return shown;
}
