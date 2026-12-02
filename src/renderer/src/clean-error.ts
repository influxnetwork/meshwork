/** Strips Electron's "Error invoking remote method" prefix from IPC errors. */
export function cleanError(err: unknown): string {
  return String((err as Error)?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}
