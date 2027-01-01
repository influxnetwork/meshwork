/**
 * Parses CSV or JSON device inventories into normalized records that can be merged into Meshwork's
 * local SQLite database. Matching prefers MAC address over IP address and merges non-destructively.
 */
import { DEVICE_TYPES, type DeviceType } from './types/device';

export interface ImportDeviceEntry {
  ip?: string;
  mac?: string;
  hostname?: string;
  vendor?: string;
  type?: DeviceType;
  os?: string;
  location?: string;
  notes?: string;
  network?: string;
}

export interface ImportSummary {
  filePath: string;
  format: 'csv' | 'json';
  total: number;
  updated: number;
  created: number;
  skipped: number;
  errors: number;
}

const VALID_TYPES = new Set<string>(DEVICE_TYPES);

const TYPE_ALIASES: Record<string, DeviceType> = {
  ap: 'ap',
  'access point': 'ap',
  accesspoint: 'ap',
  wifi: 'ap',
  'wifi ap': 'ap',
  sw: 'switch',
  switch: 'switch',
  gw: 'router',
  gateway: 'router',
  router: 'router',
  fw: 'firewall',
  firewall: 'firewall',
  srv: 'server',
  server: 'server',
  pc: 'computer',
  desktop: 'computer',
  workstation: 'computer',
  computer: 'computer',
  laptop: 'laptop',
  notebook: 'laptop',
  macbook: 'laptop',
  phone: 'phone',
  voip: 'phone',
  smartphone: 'phone',
  telefono: 'phone',
  tablet: 'tablet',
  ipad: 'tablet',
  printer: 'printer',
  stampante: 'printer',
  cam: 'camera',
  camera: 'camera',
  telecamera: 'camera',
  ipcam: 'camera',
  nvr: 'camera',
  tv: 'tv',
  nas: 'storage',
  storage: 'storage',
  ups: 'ups',
  iot: 'iot',
  sensor: 'iot',
  sensore: 'iot',
  vm: 'vm',
  container: 'vm',
  lxc: 'vm',
};

const HEADER_ALIASES: Record<string, keyof ImportDeviceEntry> = {
  ip: 'ip',
  'ip address': 'ip',
  ipaddress: 'ip',
  ipv4: 'ip',
  'indirizzo ip': 'ip',
  address: 'ip',
  mac: 'mac',
  'mac address': 'mac',
  macaddress: 'mac',
  'indirizzo mac': 'mac',
  name: 'hostname',
  hostname: 'hostname',
  nome: 'hostname',
  label: 'hostname',
  device: 'hostname',
  dispositivo: 'hostname',
  'device name': 'hostname',
  vendor: 'vendor',
  produttore: 'vendor',
  manufacturer: 'vendor',
  marca: 'vendor',
  type: 'type',
  tipo: 'type',
  'device type': 'type',
  category: 'type',
  categoria: 'type',
  os: 'os',
  'operating system': 'os',
  sistema: 'os',
  location: 'location',
  posizione: 'location',
  zona: 'location',
  place: 'location',
  room: 'location',
  locale: 'location',
  sede: 'location',
  notes: 'notes',
  note: 'notes',
  description: 'notes',
  descrizione: 'notes',
  comment: 'notes',
  commento: 'notes',
  network: 'network',
  rete: 'network',
  vlan: 'network',
  subnet: 'network',
};

const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** Validates a dotted IPv4 address. */
export function normalizeIp(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const match = IPV4_RE.exec(trimmed);
  if (!match) return undefined;
  for (let i = 1; i <= 4; i++) {
    const n = Number(match[i]);
    if (n < 0 || n > 255) return undefined;
  }
  return trimmed;
}

/** Normalizes a MAC address to lowercase colon-separated `aa:bb:cc:dd:ee:ff`. */
export function normalizeMac(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const hex = raw.trim().toLowerCase().replace(/[^0-9a-f]/g, '');
  if (hex.length !== 12) return undefined;
  return hex.match(/.{2}/g)?.join(':');
}

function normalizeText(raw: unknown, maxLen = 300): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().replace(/\s+/g, ' ');
  return clean ? clean.slice(0, maxLen) : undefined;
}

function normalizeType(raw: unknown): DeviceType | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().toLowerCase();
  if (!clean) return undefined;
  if (VALID_TYPES.has(clean)) return clean as DeviceType;
  return TYPE_ALIASES[clean];
}

function normalizeHeader(raw: string): keyof ImportDeviceEntry | undefined {
  const key = raw.replace(/^\ufeff/, '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return HEADER_ALIASES[key];
}

function applyField(out: ImportDeviceEntry, field: keyof ImportDeviceEntry, value: unknown): void {
  const text = String(value);
  if (field === 'ip') out.ip = normalizeIp(text) ?? out.ip;
  else if (field === 'mac') out.mac = normalizeMac(text) ?? out.mac;
  else if (field === 'type') out.type = normalizeType(text) ?? out.type;
  else if (field === 'notes') out.notes = normalizeText(text, 1000) ?? out.notes;
  else out[field] = normalizeText(text) ?? out[field];
}

/** Maps a plain key/value object (from JSON or a CSV row) to an ImportDeviceEntry. */
function mapRecord(record: Record<string, unknown>): ImportDeviceEntry | undefined {
  const out: ImportDeviceEntry = {};
  let extraLabel: string | undefined;
  for (const [rawKey, value] of Object.entries(record)) {
    const field = normalizeHeader(rawKey);
    if (!field || value === null || value === undefined) continue;
    const rawKeyNorm = rawKey.replace(/^\ufeff/, '').trim().toLowerCase();
    // Keep an explicit hostname/nome when a separate descriptive column (e.g. "dispositivo") is also present.
    if ((rawKeyNorm === 'dispositivo' || rawKeyNorm === 'device') && out.hostname) {
      extraLabel = normalizeText(String(value), 300);
      continue;
    }
    applyField(out, field, value);
  }
  if (extraLabel) {
    out.notes = out.notes ? `${extraLabel} — ${out.notes}` : extraLabel;
  }
  return out.ip || out.mac ? out : undefined;
}

/** Detects whether a CSV header line uses `;`, `\t`, or `,` as delimiter. */
function detectDelimiter(headerLine: string): string {
  const counts = [
    { d: ';', n: (headerLine.match(/;/g) ?? []).length },
    { d: '\t', n: (headerLine.match(/\t/g) ?? []).length },
    { d: ',', n: (headerLine.match(/,/g) ?? []).length },
  ];
  counts.sort((a, b) => b.n - a.n);
  return counts[0] && counts[0].n > 0 ? counts[0].d : ',';
}

/** RFC 4180 CSV parser supporting quoted fields, escaped quotes, and CRLF/LF newlines. */
function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

/** Parses CSV text into normalized device entries plus the count of unusable rows. */
export function parseDevicesCsv(raw: string): { entries: ImportDeviceEntry[]; errors: number } {
  const text = raw.replace(/^\ufeff/, '');
  if (!text.trim()) return { entries: [], errors: 0 };
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  const rows = parseCsvRows(text, delimiter);
  if (rows.length < 2) return { entries: [], errors: 0 };
  const headers = rows[0]!.map((h) => h.trim());
  const entries: ImportDeviceEntry[] = [];
  let errors = 0;
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i]!;
    const record: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (key) record[key] = cells[c] ?? '';
    }
    const entry = mapRecord(record);
    if (entry) entries.push(entry);
    else errors++;
  }
  return { entries, errors };
}

/**
 * Parses JSON text into normalized device entries. Accepts either a top-level array or an object
 * containing a `devices`, `assets`, or `items` array.
 */
export function parseDevicesJson(raw: string): { entries: ImportDeviceEntry[]; errors: number } {
  const text = raw.replace(/^\ufeff/, '').trim();
  if (!text) return { entries: [], errors: 0 };
  const parsed: unknown = JSON.parse(text);
  let list: unknown[] | undefined;
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const candidate = obj.devices ?? obj.assets ?? obj.items;
    if (Array.isArray(candidate)) list = candidate;
  }
  if (!list) throw new Error('JSON must be an array of devices or an object with a "devices", "assets", or "items" array.');
  const entries: ImportDeviceEntry[] = [];
  let errors = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors++;
      continue;
    }
    const entry = mapRecord(item as Record<string, unknown>);
    if (entry) entries.push(entry);
    else errors++;
  }
  return { entries, errors };
}

/** Parses either CSV or JSON based on file extension (falling back to content inspection). */
export function parseDevicesFile(content: string, filePath: string): { format: 'csv' | 'json'; entries: ImportDeviceEntry[]; errors: number } {
  const lower = filePath.toLowerCase();
  const looksJson = lower.endsWith('.json') || (!lower.endsWith('.csv') && /^[\s\ufeff]*[[{]/.test(content));
  if (looksJson) return { format: 'json', ...parseDevicesJson(content) };
  return { format: 'csv', ...parseDevicesCsv(content) };
}
