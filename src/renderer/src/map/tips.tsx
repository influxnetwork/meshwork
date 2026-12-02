/** Tips of the map: what a router port routes and the gateway addresses a router shares, shown beside the element the pointer or the keyboard is on. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SharedGateway } from '../map-model';

/**
 * The networks a router port carries, shown at once beside the port while the pointer is on it.
 * It is drawn over the whole window so device cards never cover it, and kept inside the window.
 */
export function RoutesTip({ at, port, routes }: { at: DOMRect; port?: string; routes: { vlan?: number; network: string; ip: string; port: string }[] }) {
  return (
    <AnchoredTip at={at} title={`Networks routed on ${port}`}>
      {routes.map((r) => (
        <span key={`${r.port}|${r.ip}`} className="map-port-tip-row">
          <span>{r.port}</span>
          <span>{`${r.ip}/${r.network.split('/')[1]}`}</span>
          <span>{r.vlan !== undefined ? `VLAN ${r.vlan}` : ''}</span>
        </span>
      ))}
    </AnchoredTip>
  );
}

/** The shared gateway addresses a router holds: address, network and VLAN, and whether the last reading shows it answering. */
export function GatewaysTip({ at, gateways }: { at: DOMRect; gateways: SharedGateway[] }) {
  return (
    <AnchoredTip at={at} title="Gateway addresses shared with other routers">
      {gateways.map((g) => (
        <span key={g.ip} className="map-port-tip-row">
          <span>{`${g.ip} · ${g.protocol}`}</span>
          <span>{`${g.network}${g.vlan !== undefined ? ` · VLAN ${g.vlan}` : ''}`}</span>
          <span>{g.active ? 'answers for it (last reading)' : 'who answers for it was not read'}</span>
        </span>
      ))}
    </AnchoredTip>
  );
}

/**
 * Where on screen the element a tip belongs to is, while the pointer or the keyboard is on it, and
 * the properties that element takes. The map moving under the pointer (a zoom, a drag, a click)
 * would leave the tip in the wrong place: it closes.
 */
export function useTipAt<T extends HTMLElement>() {
  const [at, setAt] = useState<DOMRect>();
  useEffect(() => {
    if (!at) return;
    const close = () => setAt(undefined);
    window.addEventListener('wheel', close, { passive: true });
    window.addEventListener('pointerdown', close);
    return () => {
      window.removeEventListener('wheel', close);
      window.removeEventListener('pointerdown', close);
    };
  }, [at]);
  const props = {
    tabIndex: 0,
    onMouseEnter: (e: React.MouseEvent<T>) => setAt(e.currentTarget.getBoundingClientRect()),
    onMouseLeave: () => setAt(undefined),
    onFocus: (e: React.FocusEvent<T>) => setAt(e.currentTarget.getBoundingClientRect()),
    onBlur: () => setAt(undefined),
  };
  return [at, props] as const;
}

/** A tip of three-column rows under a title, beside the element at `at`, kept inside the window. */
export function AnchoredTip({ at, title, children }: { at: DOMRect; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.right + 8, top: at.top });
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const fitsRight = at.right + 8 + box.width <= window.innerWidth - 8;
    const left = fitsRight ? at.right + 8 : Math.max(8, at.left - 8 - box.width);
    const top = Math.min(Math.max(8, at.top + at.height / 2 - box.height / 2), window.innerHeight - box.height - 8);
    setPos({ left, top });
  }, [at]);
  return (
    <div ref={ref} className="map-port-tip" role="tooltip" style={pos}>
      <b>{title}</b>
      {children}
    </div>
  );
}
