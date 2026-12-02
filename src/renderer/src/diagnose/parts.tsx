/** Parts the tools of the Diagnose page share. */
import type { CheckStatus } from '@shared/diagnose';

/** A host offered as a shortcut: what the chip says and what it puts in the box. */
export interface Suggestion {
  label: string;
  value: string;
}

export function StatusDot({ status }: { status: CheckStatus | 'running' | 'idle' }) {
  return <span className={`dg-dot ${status}`} aria-hidden />;
}
