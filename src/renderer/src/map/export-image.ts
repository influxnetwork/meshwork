/** The map as an image: the whole drawing, not just what is on screen. */
import { getNodesBounds, type Node } from '@xyflow/react';
import { toPng, toSvg } from 'html-to-image';

/**
 * Draws the whole map (not just what is on screen) as a PNG or SVG data URL. `credit` adds a small
 * line in the bottom margin.
 */
export async function renderMap(getNodes: () => Node[], format: 'png' | 'svg', credit: boolean): Promise<{ data: string; width: number; height: number } | undefined> {
  const el = document.querySelector<HTMLElement>('.map-canvas .react-flow__viewport');
  if (!el) return undefined;
  const canvas = document.querySelector<HTMLElement>('.map-canvas');
  canvas?.classList.add('exporting');
  // The image renderer does not carry stylesheet rules into SVG shapes, so link colours and dashes
  // are written onto each path as attributes (stylesheet rules still win on screen).
  for (const path of document.querySelectorAll<SVGPathElement>('.map-canvas .react-flow__edges path')) {
    const cs = getComputedStyle(path);
    path.setAttribute('stroke', cs.stroke);
    path.setAttribute('stroke-width', cs.strokeWidth);
    path.setAttribute('stroke-dasharray', cs.strokeDasharray === 'none' ? '' : cs.strokeDasharray);
    path.setAttribute('fill', 'none');
  }
  const bounds = getNodesBounds(getNodes());
  const pad = 48;
  const width = Math.ceil(bounds.width + pad * 2);
  const height = Math.ceil(bounds.height + pad * 2);
  const options = {
    backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || undefined,
    width,
    height,
    pixelRatio: format === 'png' ? 2 : 1,
    style: { width: `${width}px`, height: `${height}px`, transform: `translate(${pad - bounds.x}px, ${pad - bounds.y}px) scale(1)` },
  };
  const line = credit ? document.createElement('div') : undefined;
  if (line) {
    line.className = 'map-export-credit';
    line.textContent = 'Made with Meshwork · meshwork.influxnetwork.com';
    line.style.left = `${bounds.x + bounds.width}px`;
    line.style.top = `${bounds.y + bounds.height + pad / 2}px`;
    el.appendChild(line);
  }
  try {
    const data = format === 'png' ? await toPng(el, options) : await toSvg(el, options);
    return { data, width, height };
  } finally {
    line?.remove();
    canvas?.classList.remove('exporting');
  }
}
