/**
 * What the connection check and the trace found, kept outside the page so it stays while another
 * module is shown, and the actions that run them. Nothing of it is saved.
 */
import { create } from 'zustand';
import { AppWindow, Globe, Laptop, Router, Search } from 'lucide-react';
import { parseServiceTarget, type CheckStep, type CheckStepId, type LocalLink, type PublicAddress, type TraceEvent, type TraceHop } from '@shared/diagnose';
import type { ReportCheck } from '@shared/report';
import { cleanError } from '../store';

export const STEPS: { id: CheckStepId; name: string; icon: typeof Globe }[] = [
  { id: 'local', name: 'This computer', icon: Laptop },
  { id: 'gateway', name: 'Gateway', icon: Router },
  { id: 'dns', name: 'DNS', icon: Search },
  { id: 'internet', name: 'Internet', icon: Globe },
  { id: 'service', name: 'Service', icon: AppWindow },
];

/** localStorage key for the service the technician asked to check, kept between runs. */
export const SERVICE_KEY = 'diagnose-service';

export type StepState = CheckStep | { id: CheckStepId; status: 'running' | 'idle' };

export interface TraceState {
  id?: string;
  target: string;
  running: boolean;
  hops: TraceHop[];
  destination?: string;
  done?: { reached: boolean; stoppedEarly?: boolean };
  error?: string;
}

interface DiagnoseState {
  steps: Record<CheckStepId, StepState>;
  link?: LocalLink;
  /** Host, host:port or web address checked after the internet step; empty for none. */
  service: string;
  checking: boolean;
  checkedAt?: number;
  /** Public addresses of the last check: undefined before they answer, null without an answer. */
  publicAddress?: PublicAddress | null;
  trace: TraceState;
  setStep(step: StepState): void;
  set(patch: Partial<Omit<DiagnoseState, 'set' | 'setStep'>>): void;
  setTrace(patch: Partial<TraceState>): void;
}

export const idle = (id: CheckStepId): StepState => ({ id, status: 'idle' });

/** Kept outside the component so results survive switching to another module and back. */
export const useDiagnose = create<DiagnoseState>((set) => ({
  steps: { local: idle('local'), gateway: idle('gateway'), dns: idle('dns'), internet: idle('internet'), service: idle('service') },
  service: localStorage.getItem(SERVICE_KEY) ?? '',
  checking: false,
  trace: { target: '1.1.1.1', running: false, hops: [] },
  setStep: (step) => set((s) => ({ steps: { ...s.steps, [step.id]: step } })),
  set: (patch) => set(patch),
  setTrace: (patch) => set((s) => ({ trace: { ...s.trace, ...patch } })),
}));

/**
 * The last connectivity check, for the site-visit report: its finished steps and the address this
 * computer had. Undefined when no check ran in this session.
 */
export function connectivityForReport(): { checks: ReportCheck[]; checkedAt?: string; address?: string; publicAddress?: PublicAddress } | undefined {
  const d = useDiagnose.getState();
  if (!d.checkedAt || d.checking) return undefined;
  const checks = STEPS.map((s) => d.steps[s.id])
    .filter((st): st is CheckStep => st.status !== 'idle' && st.status !== 'running')
    .map((st) => ({ name: STEPS.find((s) => s.id === st.id)?.name ?? st.id, status: st.status, summary: st.summary, target: st.target }));
  return checks.length ? { checks, checkedAt: new Date(d.checkedAt).toISOString(), address: d.link?.address, publicAddress: d.publicAddress ?? undefined } : undefined;
}

const skipped = (id: CheckStepId, summary: string): CheckStep => ({ id, status: 'skipped', summary, details: [] });

/** Runs the four steps in chain order, showing each as it finishes. */
export async function runCheck() {
  const d = useDiagnose.getState();
  if (d.checking) return;
  d.set({
    checking: true,
    publicAddress: undefined,
    steps: { local: { id: 'local', status: 'running' }, gateway: idle('gateway'), dns: idle('dns'), internet: idle('internet'), service: idle('service') },
  });
  const api = window.api.diagnose;
  // Asked while the chain runs; it only needs the internet, not the earlier steps.
  const address = api
    .publicAddress()
    .then((p) => d.set({ publicAddress: p ?? null }))
    .catch(() => d.set({ publicAddress: null }));
  const guard = async (id: CheckStepId, run: () => Promise<CheckStep>) => {
    d.setStep({ id, status: 'running' });
    try {
      d.setStep(await run());
    } catch (err) {
      d.setStep({ id, status: 'fail', summary: 'Check failed', details: [cleanError(err)] });
    }
  };
  try {
    const { link, step } = await api.local();
    d.set({ link });
    d.setStep(step);
    if (link.gateway) await guard('gateway', () => api.gateway(link.gateway as string));
    else d.setStep(skipped('gateway', 'No gateway to test'));
    await guard('dns', () => api.dns(link.dnsServers));
    await guard('internet', () => api.internet());
    const service = useDiagnose.getState().service;
    if (parseServiceTarget(service)) await guard('service', () => api.service(service));
  } catch (err) {
    d.setStep({ id: 'local', status: 'fail', summary: 'Check failed', details: [cleanError(err)] });
  } finally {
    await address;
    d.set({ checking: false, checkedAt: Date.now() });
  }
}

export function startTrace(target: string) {
  const t = target.trim();
  const id = `t${Date.now()}`;
  useDiagnose.getState().setTrace({ id, target: t, running: true, hops: [], destination: undefined, done: undefined, error: undefined });
  window.api.diagnose.trace(id, t).catch((err: unknown) => useDiagnose.getState().setTrace({ running: false, error: cleanError(err) }));
}

/** Applies one trace event to the store, ignoring events from an earlier trace. */
export function onTraceEvent(e: TraceEvent) {
  const { trace, setTrace } = useDiagnose.getState();
  if (e.id !== trace.id) return;
  if (e.kind === 'start') setTrace({ destination: e.destination });
  else if (e.kind === 'hop') setTrace({ hops: [...trace.hops.filter((h) => h.n !== e.hop.n), e.hop].sort((a, b) => a.n - b.n) });
  else if (e.kind === 'done') setTrace({ running: false, destination: e.destination ?? trace.destination, done: { reached: e.reached, stoppedEarly: e.stoppedEarly } });
  else setTrace({ running: false, error: e.message });
}

/** Hosts offered as shortcuts by the quick tests: the gateway, public DNS and the configured service. */
export function useSuggestions() {
  const link = useDiagnose((s) => s.link);
  const service = parseServiceTarget(useDiagnose((s) => s.service));
  return [link?.gateway && { label: 'Gateway', value: link.gateway }, { label: 'Public DNS', value: '1.1.1.1' }, service && { label: service.host, value: service.host }].filter(
    (x): x is { label: string; value: string } => !!x,
  );
}
