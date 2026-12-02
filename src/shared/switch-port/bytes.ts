/** Reading numbers, addresses and text out of the bytes of a frame. */
export const u8 = (b: Uint8Array, i: number) => b[i] ?? 0;
export const u16 = (b: Uint8Array, i: number) => (u8(b, i) << 8) | u8(b, i + 1);
export const u32 = (b: Uint8Array, i: number) => u16(b, i) * 0x10000 + u16(b, i + 2);
export const macText = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(':');
export const ipv4Text = (b: Uint8Array) => [...b].join('.');

const decoder = new TextDecoder();
/** Announced text as one clean line; undefined when nothing printable is left. */
export function text(b: Uint8Array): string | undefined {
  const clean = decoder
    .decode(b)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .slice(0, 255);
  return clean || undefined;
}

/** Copies the fields that have a value, so absent ones do not appear as keys. */
export function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
