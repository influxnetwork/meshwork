import { readFileSync } from 'node:fs';

/** MAC prefix (first three bytes) to organisation name. */
export class VendorDb {
  constructor(private readonly prefixes: Record<string, string>) {}

  static fromFile(path: string): VendorDb {
    try {
      return new VendorDb(JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>);
    } catch {
      return new VendorDb({});
    }
  }

  get size(): number {
    return Object.keys(this.prefixes).length;
  }

  /**
   * Returns the vendor for a MAC, or "Private address" when the address is locally administered
   * (phones and laptops randomise their MAC per network, so no vendor applies).
   */
  lookup(mac: string | undefined): string | undefined {
    if (!mac) return undefined;
    const hex = mac.replace(/[^0-9a-f]/gi, '').toUpperCase();
    if (hex.length < 6) return undefined;
    // Smaller blocks are carved out of larger ones: the most specific assignment wins.
    const known = this.prefixes[hex.slice(0, 9)] ?? this.prefixes[hex.slice(0, 7)] ?? this.prefixes[hex.slice(0, 6)];
    if (known) return known;
    const firstByte = parseInt(hex.slice(0, 2), 16);
    if ((firstByte & 0b10) !== 0) return 'Private address';
    return undefined;
  }
}
