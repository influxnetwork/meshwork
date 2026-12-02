import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';
import { searchMap, type MapSearchEntry } from '../map-model';

/** Floating search over the canvas: finds a device by name, IP address, MAC address or vendor. */
export function MapSearch({ entries, shifted, onPick }: { entries: MapSearchEntry[]; shifted: boolean; onPick: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchMap(entries, query), [entries, query]);

  // Cmd/Ctrl+F puts the cursor in the search box while the map is shown.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pick = (e: MapSearchEntry) => {
    onPick(e.id);
    setOpen(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && results[active]) {
      pick(results[active]);
    } else if (e.key === 'Escape') {
      if (query) setQuery('');
      else input.current?.blur();
      setOpen(false);
    }
  };

  return (
    <div className={`map-search${shifted ? ' shifted' : ''}`} role="search">
      <Search className="icon muted" aria-hidden />
      <input
        ref={input}
        value={query}
        placeholder="Find a device: name, IP or MAC"
        aria-label="Find a device on the map"
        role="combobox"
        aria-expanded={open && !!query.trim()}
        aria-controls="map-search-results"
        aria-activedescendant={open && results[active] ? `map-search-${active}` : undefined}
        spellCheck={false}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      {query && (
        <button className="map-search-clear" aria-label="Clear the search" onClick={() => { setQuery(''); input.current?.focus(); }}>
          <X className="icon" />
        </button>
      )}
      {open && query.trim() && (
        <ul className="map-search-results" id="map-search-results" role="listbox" aria-label="Devices found">
          {results.length ? (
            results.map((r, i) => (
              <li
                key={r.id}
                id={`map-search-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? 'active' : undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(r);
                }}
              >
                <b>{r.name}</b>
                <span className="mono">{[r.ip, r.mac].filter(Boolean).join(' · ') || '—'}</span>
                {(r.port || r.vendor) && <span>{[r.port && `Port ${r.port}`, r.vendor].filter(Boolean).join(' · ')}</span>}
              </li>
            ))
          ) : (
            <li className="empty">No device on this map matches.</li>
          )}
        </ul>
      )}
    </div>
  );
}
