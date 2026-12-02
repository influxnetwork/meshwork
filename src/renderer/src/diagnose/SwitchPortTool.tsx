/**
 * Switch port: shows which switch and port this computer's cable reaches, from the announcements
 * the switch sends on that port. The drawing follows the real state of the cable and the
 * instructions move on by themselves as the app sees each step: listening, cable out, link up,
 * answer. Results stay while the app is open and are not saved.
 */
import { useEffect, useState } from 'react';
import { EthernetPort, Laptop, Play, Square } from 'lucide-react';
import { readSwitchPort, type Neighbour, type SwitchPortAnswer, type SwitchPortSession } from '@shared/switch-port';
import { useStore } from '../store';
import { Copyable } from '../ui';
import { beyondNote, elsewhereNote, label, needs, portNote, reachLine, seconds, start, step, stopNote, useSwitchPort, watts } from './switch-port-state';

/** What is known of the port besides its name, as rows of a name and a value. `since` is when listening began or the link came up. */
function portFacts(n: Neighbour, since: number | undefined, cycled: boolean): [string, React.ReactNode][] {
  const facts: [string, React.ReactNode][] = [];
  if (n.vlan !== undefined) facts.push(['VLAN', n.vlan]);
  if (n.voiceVlan !== undefined) facts.push(['Voice VLAN', n.voiceVlan]);
  if (n.poeMilliwatts !== undefined) facts.push(['Power on offer', watts(n.poeMilliwatts)]);
  if (n.duplex) facts.push(['Duplex', n.duplex === 'full' ? 'Full' : 'Half']);
  if (n.model) facts.push(['Model', n.model]);
  if (n.address) facts.push(['Management address', <Copyable key="a" value={n.address} label="management address" mono />]);
  facts.push(['Heard over', n.protocols.map((p) => p.toUpperCase()).join(' and ')]);
  if (since !== undefined) facts.push(['Answered', `${seconds(Math.max(0, n.firstAt - since))} after ${cycled ? 'the link came up' : 'listening began'}`]);
  return facts;
}

/** The switch and the port the cable reaches, with what is known of the port. */
function Reached({ n, since, cycled, note }: { n: Neighbour; since?: number; cycled: boolean; note?: string }) {
  return (
    <>
      <div className="sp-where">
        <span className="muted">{n.kind === 'phone' ? 'Phone' : 'Switch'}</span>
        <b>{label(n)}</b>
        <span className="muted">Port</span>
        <b className="mono">{n.port ?? '—'}</b>
      </div>
      <dl className="sp-facts">
        {portFacts(n, since, cycled).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="muted sp-note">{note}</p>}
      {n.kind === 'phone' && <p className="muted sp-note">The nearest device is a phone with a pass-through port; the switch is behind it.</p>}
    </>
  );
}

function Answer({ answer, listenedMs, since, cycled, listening }: { answer: SwitchPortAnswer; listenedMs: number; since?: number; cycled: boolean; listening: boolean }) {
  const line = reachLine(answer, listenedMs);
  const beyond = beyondNote(answer);
  const elsewhere = elsewhereNote(answer);
  return (
    <div className="sp-answer">
      {answer.neighbour && <Reached n={answer.neighbour} since={since} cycled={cycled} note={portNote(answer.neighbour, listenedMs, listening)} />}
      <div className={`dg-verdict ${line.status}`} role="status">
        <span className={`dg-dot ${line.status === 'wait' ? 'running' : line.status}`} aria-hidden />
        <span>{line.text}</span>
      </div>
      {beyond && <p className="muted sp-note">{beyond}</p>}
      {elsewhere && <p className="muted sp-note">{elsewhere}</p>}
    </div>
  );
}

/** What the tool needs to find a switch, shown before listening. */
function Needs({ windows }: { windows: boolean }) {
  return (
    <div className="sp-needs">
      <span className="muted">What it needs</span>
      <ul>
        {needs(windows).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

/** The time now, read twice a second while a session listens. */
function useNowWhileListening(phase: SwitchPortSession['phase']): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phase !== 'listening') return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [phase]);
  return now;
}

/** Without a session the drawing still follows the cable, from a light check every two seconds. */
function useCableWatch(phase: SwitchPortSession['phase']): void {
  useEffect(() => {
    if (phase !== 'idle') return;
    let live = true;
    const read = () =>
      window.api.diagnose.switchPortStatus().then(
        (status) => {
          if (!live || useSwitchPort.getState().phase !== 'idle') return;
          useSwitchPort.setState({ linked: status.linked });
          // A session opened before this window was: join it.
          if (status.listening) start();
        },
        () => undefined,
      );
    let busy = false;
    const poll = () => {
      if (busy) return;
      busy = true;
      void read().finally(() => (busy = false));
    };
    poll();
    const timer = setInterval(poll, 2000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [phase]);
}

/** When listening ends by itself, and the button that starts or stops it. */
function ListenControls({ s }: { s: SwitchPortSession }) {
  // Ending a session takes a moment: the capture is closed and what it wrote removed. The button says so at once.
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    if (s.phase === 'idle') setStopping(false);
  }, [s.phase]);
  const stop = () => {
    setStopping(true);
    void window.api.diagnose.switchPortStop();
  };
  return (
    <div className="right">
      {s.phase === 'listening' && s.endsAt && <span className="muted dg-when">Listening until {new Date(s.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
      {s.phase === 'idle' ? (
        <button className="btn primary" onClick={start}>
          <Play className="icon" /> {s.stoppedAt ? 'Listen again' : 'Start listening'}
        </button>
      ) : (
        <button className="btn" disabled={stopping} onClick={stop}>
          <Square className="icon" /> {stopping ? 'Stopping…' : 'Stop'}
        </button>
      )}
    </div>
  );
}

/** How the wire is drawn: loose with no link, moving while listening or waiting, and in the colour of the answer once there is one. */
function cableLook(s: SwitchPortSession, status: 'ok' | 'wait' | 'warn' | undefined): string {
  if (!s.linked) return 'loose';
  if (status) return status === 'wait' ? 'live' : status;
  return s.phase === 'listening' ? 'live' : '';
}

/** The drawing of this computer, the wire and the port it reaches, named once it is known. */
function CableDrawing({ look, linked, neighbour }: { look: string; linked: boolean; neighbour?: Neighbour }) {
  return (
    <div className={`sp-cable ${look}`} role="img" aria-label={linked ? 'Cable plugged in' : 'Cable not plugged in'}>
      <span className="sp-icon">
        <Laptop className="icon" />
      </span>
      <span className="sp-wire" aria-hidden>
        <i />
        <i className="sp-gap" />
        <i />
      </span>
      <span className="sp-icon">
        <EthernetPort className="icon" />
      </span>
      <span className="sp-label">This computer</span>
      <span />
      <span className="sp-label">
        {neighbour ? (
          <>
            {label(neighbour)}
            {neighbour.port && <span className="mono"> {neighbour.port}</span>}
          </>
        ) : (
          'Switch'
        )}
      </span>
    </div>
  );
}

export function SwitchPortTool() {
  const s = useSwitchPort();
  // Windows asks an administrator to allow the capture; macOS asks for a password.
  const windows = useStore((st) => st.info?.platform === 'win32');
  const now = useNowWhileListening(s.phase);
  useCableWatch(s.phase);

  const listenedMs = s.since === undefined ? 0 : Math.max(0, (s.stoppedAt ?? now) - s.since);
  const answer = readSwitchPort(s.heard, listenedMs);
  const line = answer ? reachLine(answer, listenedMs) : undefined;
  const instruction = answer ? undefined : step(s, listenedMs, windows);
  const note = s.startError ?? stopNote(s.stop, windows);

  return (
    <section className="panel dg-panel">
      <div className="panel-h">
        Switch port <span className="beta-tag" title="Beta: results may change between versions.">Beta</span>
        <span className="sub">Which switch and port this computer&rsquo;s cable reaches, from what the switch announces on it.</span>
        <ListenControls s={s} />
      </div>
      <div className="sp-body">
        <CableDrawing look={cableLook(s, line?.status)} linked={s.linked} neighbour={answer?.neighbour} />
        <div className="sp-side" aria-live="polite">
          {note && <p className="dg-error sp-note">{note}</p>}
          {answer ? (
            <Answer answer={answer} listenedMs={listenedMs} since={s.since} cycled={s.cycled} listening={s.phase === 'listening'} />
          ) : (
            instruction && (
              <div className="sp-step">
                <b>{instruction.title}</b>
                <p className="muted">{instruction.help}</p>
                {s.phase === 'idle' && <Needs windows={windows} />}
              </div>
            )
          )}
          {answer && s.phase === 'listening' && <p className="muted sp-note">Still listening: move the cable to another jack to identify it.</p>}
        </div>
      </div>
    </section>
  );
}