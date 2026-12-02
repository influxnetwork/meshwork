export function compareVersions(a: string, b: string): number;
export function staleKeys(
  keys: string[],
  options: { prefix: string; productName: string; keep: number; protect?: string[] },
): string[];
