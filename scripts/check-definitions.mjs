// Checks the device definitions in src/shared/fingerprint/definitions: every file is listed and
// named after its maker, every definition is well formed, every example gives what it expects and
// no definition recognises a reading it lists under "notClaimed". Exits with 1 when something is
// wrong, after listing it.
//   pnpm definitions
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const folder = 'src/shared/fingerprint/definitions';
const source = '/src/shared/fingerprint';

/** The maker a file names, or undefined when it cannot be read as JSON holding one. */
function makerIn(name) {
  try {
    const { maker } = JSON.parse(readFileSync(join(root, folder, name), 'utf8'));
    return typeof maker === 'string' ? maker : undefined;
  } catch {
    return undefined;
  }
}

/** The files whose name is not that of their maker, in lower case with hyphens. */
function misnamed(files, makerSlug) {
  const found = [];
  for (const name of files) {
    const maker = makerIn(name);
    if (maker === undefined) found.push(`${folder}/${name}: not JSON with a "maker"`);
    else if (name !== `${makerSlug(maker)}.json`) found.push(`${folder}/${name}: holds the definitions of ${maker} and must be named ${makerSlug(maker)}.json`);
  }
  return found;
}

/** The files of the folder that definitions/index.ts does not list, read from its text. */
function unlisted(files) {
  const index = readFileSync(join(root, folder, 'index.ts'), 'utf8');
  return files.filter((name) => !index.includes(`'./${name}'`)).map((name) => `${folder}/${name}: not listed in definitions/index.ts`);
}

/** Loads modules of the app's source through Vite, which reads TypeScript and JSON as the build does. */
const server = await createServer({ root, configFile: false, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });

const found = [];
let summary = '';
try {
  const files = readdirSync(join(root, folder)).filter((name) => name.endsWith('.json'));
  const { makerSlug } = await server.ssrLoadModule(`${source}/catalogue/key.ts`);
  found.push(...misnamed(files, makerSlug), ...unlisted(files));
  // A malformed file stops the load of what follows: the message names the maker and the definition.
  const { DEFINITIONS, READ_RULES, readVerdict } = await server.ssrLoadModule(`${source}/index.ts`);
  const { compileRules } = await server.ssrLoadModule(`${source}/engine.ts`);
  compileRules(READ_RULES);
  const { exampleFailures } = await server.ssrLoadModule(`${source}/catalogue/examples.ts`);
  found.push(...exampleFailures(DEFINITIONS, readVerdict));
  summary = `${DEFINITIONS.reduce((n, file) => n + file.definitions.length, 0)} in ${files.length} files`;
} catch (err) {
  found.push(err instanceof Error ? err.message : String(err));
} finally {
  await server.close();
}

for (const line of found) console.error(line);
console.log(found.length ? `${found.length} problem${found.length === 1 ? '' : 's'} in the device definitions` : `Device definitions: ${summary}, every example as expected`);
process.exit(found.length ? 1 : 0);
