/** Starting other programs of the system. */
import { spawn } from 'node:child_process';

export function systemRoot(): string {
  return process.env.SystemRoot ?? 'C:\\Windows';
}

/** Starts a program that outlives this call. Resolves once it has started, rejects if it cannot be started. */
export function launchDetached(cmd: string, args: string[], verbatim = false): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      shell: false,
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
      windowsVerbatimArguments: verbatim,
    });
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
    child.once('error', () => reject(new Error(`Could not start ${cmd.split(/[\\/]/).pop()}.`)));
  });
}
