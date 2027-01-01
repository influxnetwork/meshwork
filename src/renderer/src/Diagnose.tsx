/**
 * Diagnose: answers "is it the network or the provider?" by testing each link from this computer
 * to the internet, and traces the route to any host hop by hop. Results stay while the app is open
 * and are not saved.
 */
import { useEffect, useState } from 'react';
import { CheckPanel } from './diagnose/CheckPanel';
import { TracePanel } from './diagnose/TracePanel';
import { LivePing } from './diagnose/LivePing';
import { PortTest } from './diagnose/PortTest';
import { DnsTool } from './diagnose/DnsTool';
import { MtuTool } from './diagnose/MtuTool';
import { DhcpTool } from './diagnose/DhcpTool';
import { SwitchPortTool } from './diagnose/SwitchPortTool';
import { useCanListen } from './diagnose/use-can-listen';
import { onTraceEvent, useDiagnose, useSuggestions } from './diagnose/state';
import { useI18n, type TranslationKey } from './i18n';

// Subscribed once for the life of the window, so a trace keeps updating while another module is shown.
window.api.diagnose.onTrace(onTraceEvent);

const TOOLS: { id: 'check' | 'trace' | 'ping' | 'ports' | 'dns' | 'mtu' | 'dhcp' | 'switchport'; labelKey: TranslationKey; beta?: true }[] = [
  { id: 'check', labelKey: 'diag.tab.check' },
  { id: 'trace', labelKey: 'diag.tab.trace' },
  { id: 'ping', labelKey: 'diag.tab.ping' },
  { id: 'ports', labelKey: 'diag.tab.ports' },
  { id: 'dns', labelKey: 'diag.tab.dns' },
  { id: 'mtu', labelKey: 'diag.tab.mtu' },
  { id: 'dhcp', labelKey: 'diag.tab.dhcp', beta: true },
  { id: 'switchport', labelKey: 'diag.tab.switchport', beta: true },
];
type ToolId = (typeof TOOLS)[number]['id'];

/** Tool shown when Diagnose opens again in the same session. */
let lastTool: ToolId = 'check';

export function Diagnose() {
  const { t: tr } = useI18n();
  const [tool, setTool] = useState<ToolId>(lastTool);
  const suggestions = useSuggestions();
  const choose = (id: ToolId) => {
    lastTool = id;
    setTool(id);
  };
  // The gateway shortcut needs this computer's connection, which the check also reads.
  const link = useDiagnose((s) => s.link);
  useEffect(() => {
    if (!link) void window.api.diagnose.local().then(({ link: l }) => useDiagnose.getState().set({ link: l }), () => undefined);
  }, [link]);
  // The switch port tab appears only where the build can capture on the wired port.
  const listens = useCanListen();
  const tools = TOOLS.filter((t) => t.id !== 'switchport' || listens);
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = tools.findIndex((t) => t.id === tool);
    const next = tools[(i + step + tools.length) % tools.length] as (typeof TOOLS)[number];
    choose(next.id);
    document.getElementById(`dg-tab-${next.id}`)?.focus();
  };
  return (
    <div className="page dg-page">
      <div className="page-h">
        <div>
          <h1>{tr('diag.title')}</h1>
          <p>{tr('diag.subtitle')}</p>
        </div>
      </div>
      <div className="dg-tabs" role="tablist" aria-label={tr('diag.toolsLabel')} onKeyDown={onKey}>
        {tools.map((t) => (
          <button
            key={t.id}
            id={`dg-tab-${t.id}`}
            role="tab"
            aria-selected={tool === t.id}
            aria-controls="dg-tool"
            tabIndex={tool === t.id ? 0 : -1}
            onClick={() => choose(t.id)}
          >
            {tr(t.labelKey)}
            {t.beta && <span className="beta-tag">{tr('diag.beta')}</span>}
          </button>
        ))}
      </div>
      <div id="dg-tool" role="tabpanel" aria-labelledby={`dg-tab-${tool}`}>
        {tool === 'check' ? (
          <CheckPanel />
        ) : tool === 'trace' ? (
          <TracePanel />
        ) : tool === 'ping' ? (
          <LivePing suggestions={suggestions} />
        ) : tool === 'ports' ? (
          <PortTest suggestions={suggestions} />
        ) : tool === 'dns' ? (
          <DnsTool />
        ) : tool === 'mtu' ? (
          <MtuTool suggestions={suggestions} />
        ) : tool === 'switchport' && listens ? (
          <SwitchPortTool />
        ) : (
          <DhcpTool />
        )}
      </div>
    </div>
  );
}
