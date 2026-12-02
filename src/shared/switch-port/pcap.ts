/** Frames out of a capture stream, as it grows. */
export interface CapturedFrame {
  /** Capture time in ms since the epoch. */
  at: number;
  frame: Uint8Array;
}

const PCAP_HEADER = 24;
const PCAP_RECORD = 16;
const PCAP_ETHERNET = 1;
/** No Ethernet frame is longer; a larger record length means the stream is damaged. */
const PCAP_MAX_FRAME = 262_144;

/**
 * Reads frames out of a capture stream (the classic pcap format) as it grows. Bytes are pushed in
 * pieces of any size; each push returns the frames completed by it. A stream that is not a
 * capture, is not Ethernet or holds an impossible record sets `broken` and yields nothing more.
 */
export class PcapReader {
  broken = false;
  private pending: Uint8Array = new Uint8Array(0);
  private littleEndian: boolean | undefined;
  private nanoseconds = false;

  push(chunk: Uint8Array): CapturedFrame[] {
    if (this.broken) return [];
    const joined = new Uint8Array(this.pending.length + chunk.length);
    joined.set(this.pending);
    joined.set(chunk, this.pending.length);
    const view = new DataView(joined.buffer);
    const out: CapturedFrame[] = [];
    let at = 0;
    if (this.littleEndian === undefined) {
      if (joined.length < PCAP_HEADER) {
        this.pending = joined;
        return out;
      }
      const magic = view.getUint32(0, false);
      if (magic === 0xa1b2c3d4 || magic === 0xa1b23c4d) this.littleEndian = false;
      else if (magic === 0xd4c3b2a1 || magic === 0x4d3cb2a1) this.littleEndian = true;
      else return this.fail();
      this.nanoseconds = magic === 0xa1b23c4d || magic === 0x4d3cb2a1;
      if (view.getUint32(20, this.littleEndian) !== PCAP_ETHERNET) return this.fail();
      at = PCAP_HEADER;
    }
    const little = this.littleEndian;
    while (joined.length - at >= PCAP_RECORD) {
      const length = view.getUint32(at + 8, little);
      if (length > PCAP_MAX_FRAME) {
        this.fail();
        return out;
      }
      if (joined.length - at - PCAP_RECORD < length) break;
      const fraction = view.getUint32(at + 4, little);
      out.push({
        at: view.getUint32(at, little) * 1000 + Math.floor(fraction / (this.nanoseconds ? 1_000_000 : 1_000)),
        frame: joined.slice(at + PCAP_RECORD, at + PCAP_RECORD + length),
      });
      at += PCAP_RECORD + length;
    }
    this.pending = joined.slice(at);
    return out;
  }

  private fail(): CapturedFrame[] {
    this.broken = true;
    this.pending = new Uint8Array(0);
    return [];
  }
}
