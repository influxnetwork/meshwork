import { useEffect, useRef, useState } from 'react';

/** dBm grid lines for a plot whose −90…−30 dBm span is `span` pixels tall, at least 14 px apart. */
export function dbmTicks(span: number): number[] {
  const step = span / 6 >= 14 ? 10 : span / 3 >= 14 ? 20 : 30;
  const ticks: number[] = [];
  for (let v = -30; v >= -90; v -= step) ticks.unshift(v);
  return ticks;
}

/**
 * Measures the space it is given and renders a chart for exactly that size, so charts grow and
 * shrink with the window without stretching text.
 */
export function ChartBox({ children }: { children: (size: { width: number; height: number }) => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize((s) => (Math.round(width) === s.width && Math.round(height) === s.height ? s : { width: Math.round(width), height: Math.round(height) }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="chart-box">
      {size.width > 0 && size.height > 0 && children(size)}
    </div>
  );
}
