import { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { FileSpreadsheet, Search } from 'lucide-react';
import { toCsv } from '@shared/csv';
import { cleanError, useStore } from '../store';
import { CATEGORIES, CONNECTION_COLUMNS, connectionCells, searchMap, type Category, type ConnectionRow } from '../map-model';

/**
 * Export of where each device is connected: kinds of device to include, an optional text filter
 * (name, IP, MAC or vendor, like the map search) and a preview of the first rows.
 */
export function ExportConnectionsDialog({
  open,
  onOpenChange,
  rows,
  hasSwitchData,
  fileBase,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  rows: ConnectionRow[];
  hasSwitchData: boolean;
  fileBase: string;
}) {
  const toast = useStore((s) => s.toast);
  const [kinds, setKinds] = useState<Set<Category>>(() => new Set(CATEGORIES.map((c) => c.id)));
  const [text, setText] = useState('');
  const [seenOnly, setSeenOnly] = useState(false);
  const counts = useMemo(() => {
    const m = new Map<Category, number>();
    for (const r of rows) m.set(r.category, (m.get(r.category) ?? 0) + 1);
    return m;
  }, [rows]);
  const chosen = useMemo(() => {
    let list = rows.filter((r) => kinds.has(r.category) && (!seenOnly || r.confirmed));
    if (text.trim()) {
      const match = new Set(
        searchMap(
          list.map((r) => ({ id: r.id, ...r.device, port: r.switchPort })),
          text,
          Infinity,
        ).map((e) => e.id),
      );
      list = list.filter((r) => match.has(r.id));
    }
    return list;
  }, [rows, kinds, text, seenOnly]);

  const toggle = (c: Category) =>
    setKinds((k) => {
      const next = new Set(k);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });

  const save = async () => {
    try {
      const path = await window.api.map.saveCsv(toCsv(CONNECTION_COLUMNS, chosen.map(connectionCells)), fileBase);
      if (path) {
        toast('success', `Exported ${chosen.length} ${chosen.length === 1 ? 'device' : 'devices'} to ${path}`);
        onOpenChange(false);
      }
    } catch (err) {
      toast('error', cleanError(err));
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content className="dialog export-connections">
          <Dialog.Title asChild>
            <h2>Export connections</h2>
          </Dialog.Title>
          <Dialog.Description className="muted" style={{ margin: '0 0 12px', fontSize: 12.5 }}>
            One row per scanned device: what it is plugged into, the switch and port, VLAN, PoE and the path to the
            gateway. Connections come from the switches read over SNMP; one no switch has seen is left blank, never guessed.
          </Dialog.Description>
          {!hasSwitchData && (
            <div className="export-notice" role="note">
              <b>No switch data for this network.</b> Without an SNMP community the app cannot tell where devices are
              plugged in: the file will list the devices with their addresses and leave the connection columns empty. Set
              up the SNMP community in the map panel and read the switches first.
            </div>
          )}

          <div className="export-label">Kinds of device</div>
          <div className="export-kinds" role="group" aria-label="Kinds of device">
            {CATEGORIES.filter((c) => counts.get(c.id)).map((c) => (
              <button key={c.id} className="chip-toggle" aria-pressed={kinds.has(c.id)} onClick={() => toggle(c.id)}>
                {c.label} <span className="muted">{counts.get(c.id)}</span>
              </button>
            ))}
          </div>

          <label className="export-label" htmlFor="export-text">
            Only devices matching <span className="muted">(optional)</span>
          </label>
          <div className="input">
            <Search className="icon" aria-hidden />
            <input id="export-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, IP, MAC or vendor, e.g. Hikvision or 10.0.0." spellCheck={false} />
          </div>

          <label className="export-check">
            <input type="checkbox" checked={seenOnly} onChange={(e) => setSeenOnly(e.target.checked)} disabled={!hasSwitchData} />
            Only devices a switch has seen (skip assumed links)
          </label>

          <div className="export-preview" aria-label="Preview">
            {chosen.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Device</th>
                    <th>Connected to</th>
                    <th>Switch · port</th>
                  </tr>
                </thead>
                <tbody>
                  {chosen.slice(0, 6).map((r) => (
                    <tr key={r.id}>
                      <td>
                        <b>{r.device.name}</b>
                        <span className="mono">{r.device.ip ?? r.device.mac ?? ''}</span>
                      </td>
                      {r.confirmed ? (
                        <>
                          <td>{r.connectedTo?.name ?? '—'}</td>
                          <td>{r.switch ? `${r.switch.name}${r.switchPort ? ` · ${r.switchPort}` : ''}` : '—'}</td>
                        </>
                      ) : (
                        <td colSpan={2} className="muted">
                          Not known: no switch has seen it
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted">No device matches these filters.</p>
            )}
            {chosen.length > 6 && <p className="muted">…and {chosen.length - 6} more in the file.</p>}
          </div>

          <div className="row">
            <Dialog.Close asChild>
              <button className="btn">Cancel</button>
            </Dialog.Close>
            <button className="btn primary" disabled={!chosen.length} onClick={() => void save()}>
              <FileSpreadsheet className="icon" /> Export {chosen.length} {chosen.length === 1 ? 'device' : 'devices'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
