import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

const WAIT_MS = 8000;
const SIGNS = ["scroll", "pointerdown", "keydown"] as const;

/**
 * A part far down a page. Its data and drawing wait until the reader comes near or does anything,
 * so a slow phone shows the top of the page first. It never waits longer than some seconds, because
 * a screen reader can list the headings of a page without scrolling. Use it with `lazy` parts.
 */
export function Later({ height = "24rem", children }: { height?: string; children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => !("IntersectionObserver" in window));

  useEffect(() => {
    if (now || !place.current) return;
    const start = () => setNow(true);
    const near = new IntersectionObserver((items) => items.some((item) => item.isIntersecting) && start(), {
      rootMargin: "300px",
    });
    near.observe(place.current);
    const timer = setTimeout(start, WAIT_MS);
    for (const sign of SIGNS) window.addEventListener(sign, start, { once: true, passive: true });
    return () => {
      near.disconnect();
      clearTimeout(timer);
      for (const sign of SIGNS) window.removeEventListener(sign, start);
    };
  }, [now]);

  const space = <div ref={place} style={{ minHeight: height }} />;
  return now ? <Suspense fallback={space}>{children}</Suspense> : space;
}

/** Text that opens on demand. A long table inside is only built when somebody opens it. */
export function More({ summary, className, children }: { summary: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className={className} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{summary}</summary>
      {open && children}
    </details>
  );
}
