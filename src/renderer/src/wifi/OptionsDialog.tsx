import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { KEEP_CHOICES, type WifiOptions } from '../wifi-model';

export function OptionsDialog({ open, onOpenChange, options, onChange }: { open: boolean; onOpenChange: (o: boolean) => void; options: WifiOptions; onChange: (o: WifiOptions) => void }) {
  const [full, setFull] = useState(String(options.fullDbm));
  const [empty, setEmpty] = useState(String(options.emptyDbm));
  useEffect(() => {
    if (open) {
      setFull(String(options.fullDbm));
      setEmpty(String(options.emptyDbm));
    }
  }, [open, options.fullDbm, options.emptyDbm]);
  const fullN = Number(full);
  const emptyN = Number(empty);
  const scaleOk = Number.isInteger(fullN) && Number.isInteger(emptyN) && fullN <= 0 && emptyN >= -120 && fullN > emptyN;
  const commitScale = () => scaleOk && onChange({ ...options, fullDbm: fullN, emptyDbm: emptyN });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content className="dialog wifi-options">
          <Dialog.Title asChild>
            <h2>WiFi options</h2>
          </Dialog.Title>
          <Dialog.Description className="muted" style={{ margin: '0 0 14px', fontSize: 12.5 }}>
            Saved on this computer.
          </Dialog.Description>
          <div className="opt-row">
            <div>
              <b>Keep networks after they disappear</b>
              <p>Access points stay listed, greyed out, for this long after a scan stops reporting them.</p>
            </div>
            <span className="seg" role="group" aria-label="Keep networks">
              {KEEP_CHOICES.map((m) => (
                <button key={m} aria-pressed={options.keepMinutes === m} onClick={() => onChange({ ...options, keepMinutes: m })}>
                  {m ? `${m} min` : 'Off'}
                </button>
              ))}
            </span>
          </div>
          <div className="opt-row">
            <div>
              <b>Show signal as</b>
              <p>Graphs keep their dBm scale.</p>
            </div>
            <span className="seg" role="group" aria-label="Signal unit">
              <button aria-pressed={options.unit === 'dbm'} onClick={() => onChange({ ...options, unit: 'dbm' })}>
                dBm
              </button>
              <button aria-pressed={options.unit === 'percent'} onClick={() => onChange({ ...options, unit: 'percent' })}>
                Percent
              </button>
            </span>
          </div>
          <div className={`opt-row${options.unit === 'percent' ? '' : ' off'}`}>
            <div>
              <b>Percent scale</b>
              <p>{scaleOk ? `${options.fullDbm} dBm or stronger is 100%, ${options.emptyDbm} dBm or weaker is 0%.` : 'The 100% level must be stronger (closer to 0) than the 0% level.'}</p>
            </div>
            <div className="opt-scale">
              <label>
                100% at
                <span className="input">
                  <input
                    value={full}
                    inputMode="numeric"
                    disabled={options.unit !== 'percent'}
                    aria-label="Signal level shown as 100 percent, in dBm"
                    aria-invalid={!scaleOk}
                    onChange={(e) => setFull(e.target.value)}
                    onBlur={commitScale}
                    onKeyDown={(e) => e.key === 'Enter' && commitScale()}
                  />
                  dBm
                </span>
              </label>
              <label>
                0% at
                <span className="input">
                  <input
                    value={empty}
                    inputMode="numeric"
                    disabled={options.unit !== 'percent'}
                    aria-label="Signal level shown as 0 percent, in dBm"
                    aria-invalid={!scaleOk}
                    onChange={(e) => setEmpty(e.target.value)}
                    onBlur={commitScale}
                    onKeyDown={(e) => e.key === 'Enter' && commitScale()}
                  />
                  dBm
                </span>
              </label>
            </div>
          </div>
          <div className="row">
            <Dialog.Close asChild>
              <button className="btn primary">Done</button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
