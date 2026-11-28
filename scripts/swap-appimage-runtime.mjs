// Replaces the runtime at the head of the Linux AppImage with the current upstream "type2" runtime.
// electron-builder's bundled runtime (2019) loads libfuse.so.2 at start, which newer distributions no
// longer install. The upstream runtime links FUSE 3 statically, so the AppImage needs only fusermount.
//
// The runtime is downloaded once from a pinned release and checked against a pinned SHA-256 before use.
// An AppImage is the runtime (an ELF file) with the SquashFS image appended directly after it.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const RELEASE = '20251108';
const SHA256 = '2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d';
const URL = `https://github.com/AppImage/type2-runtime/releases/download/${RELEASE}/runtime-x86_64`;

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const dir = join('release', version);
const name = readdirSync(dir).find((f) => f.endsWith('.AppImage'));
if (!name) throw new Error(`No AppImage found in ${dir}`);

/** Size of an ELF file as the runtime computes it: the end of its section header table. */
function elfEnd(b) {
  if (b.readUInt32BE(0) !== 0x7f454c46 || b[4] !== 2) throw new Error('Not a 64-bit ELF file.');
  return Number(b.readBigUInt64LE(0x28)) + b.readUInt16LE(0x3a) * b.readUInt16LE(0x3c);
}
const sha = (b, algo, enc) => createHash(algo).update(b).digest(enc);

const cache = join(homedir(), '.cache', 'meshwork');
const cached = join(cache, `type2-runtime-${RELEASE}-x86_64`);
let runtime;
if (existsSync(cached)) runtime = readFileSync(cached);
else {
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`Could not download the AppImage runtime: ${res.status}`);
  runtime = Buffer.from(await res.arrayBuffer());
  mkdirSync(cache, { recursive: true });
  writeFileSync(cached, runtime);
}
if (sha(runtime, 'sha256', 'hex') !== SHA256) throw new Error('The AppImage runtime does not match its pinned checksum.');
if (elfEnd(runtime) !== runtime.length) throw new Error('The AppImage runtime has unexpected trailing data.');

const path = join(dir, name);
const image = readFileSync(path);
if (image.subarray(0, runtime.length).equals(runtime)) {
  console.log(`${name} already uses the type2 runtime ${RELEASE}.`);
  process.exit(0);
}
const start = elfEnd(image);
if (image.toString('latin1', start, start + 4) !== 'hsqs') throw new Error('The AppImage has no SquashFS image after its runtime.');
const out = Buffer.concat([runtime, image.subarray(start)]);
writeFileSync(path, out, { mode: 0o755 });

// The update manifest names the AppImage's checksum and size. The block map describes the old layout.
const yml = join(dir, 'latest-linux.yml');
if (existsSync(yml)) {
  const digest = sha(out, 'sha512', 'base64');
  const text = readFileSync(yml, 'utf8')
    .split('\n')
    .filter((l) => !/^\s*blockMapSize:/.test(l))
    .join('\n')
    .replace(/(url: [^\n]*\.AppImage\n\s*sha512: )\S+(\n\s*size: )\d+/, `$1${digest}$2${out.length}`)
    .replace(/(path: [^\n]*\.AppImage\nsha512: )\S+/, `$1${digest}`);
  writeFileSync(yml, text);
}
console.log(`${name}: runtime replaced with type2-runtime ${RELEASE} (${runtime.length} bytes).`);
