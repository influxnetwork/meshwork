/** The scan targets as the user types them: addresses, ranges and blocks separated by commas, semicolons or spaces. */
export function splitTokens(text: string): string[] {
  return text
    .split(/[;,\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}
