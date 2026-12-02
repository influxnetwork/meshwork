import { ChevronDown, ChevronRight } from 'lucide-react';

/** A titled part of the side panel that folds away; which parts are open is remembered. */
export function MapSection({
  id,
  title,
  count,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  open: Record<string, boolean>;
  onToggle: (id: string) => void;
  children: React.ReactNode;
}) {
  const expanded = open[id] ?? true;
  return (
    <section className="map-section">
      <button className="map-section-h" aria-expanded={expanded} aria-controls={`map-section-${id}`} onClick={() => onToggle(id)}>
        {expanded ? <ChevronDown className="icon" /> : <ChevronRight className="icon" />}
        <span>{title}</span>
        {count !== undefined && <span className="map-count">{count}</span>}
      </button>
      {expanded && (
        <div className="map-section-body" id={`map-section-${id}`}>
          {children}
        </div>
      )}
    </section>
  );
}
