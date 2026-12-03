/**
 * Signs Windows executables for the direct-download build with Azure Artifact Signing, through
 * the `jsign` command, so the installer can be signed on any system the build runs on.
 * electron-builder calls the exported function once for every file it wants signed.
 *
 * All values are read from the environment (scripts/release-env.sh loads them from a file
 * outside the repository):
 *
 *   AZURE_TENANT_ID              directory (tenant) ID of the app registration
 *   AZURE_CLIENT_ID              application (client) ID of the app registration
 *   AZURE_CLIENT_SECRET          client secret of the app registration
 *   MESHWORK_WIN_SIGN_ENDPOINT   signing endpoint of the account's region, e.g. eus.codesigning.azure.net
 *   MESHWORK_WIN_SIGN_ACCOUNT    signing account name
 *   MESHWORK_WIN_SIGN_PROFILE    certificate profile name
 *   MESHWORK_WIN_PUBLISHER       optional: common name of the certificate; when set, installed
 *                                copies accept an update only if it is signed with that name
 *
 * With none of the six required values set the build is left unsigned. With only some of them
 * set the build stops. `isSigned` tells whether a built file carries a signature, so a publishing
 * step can refuse an installer that does not.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');

const REQUIRED = [
  'AZURE_TENANT_ID',
  'AZURE_CLIENT_ID',
  'AZURE_CLIENT_SECRET',
  'MESHWORK_WIN_SIGN_ENDPOINT',
  'MESHWORK_WIN_SIGN_ACCOUNT',
  'MESHWORK_WIN_SIGN_PROFILE',
];
const TOKEN_SCOPE = 'https://codesigning.azure.net/.default';
const TIMESTAMP_URL = 'http://timestamp.acs.microsoft.com';
/** Name of the variable the access token is handed to jsign in, so it never shows in the process list. */
const TOKEN_VARIABLE = 'MESHWORK_WIN_SIGN_TOKEN';
/** A token is asked for again when it has less than this left, in milliseconds. */
const TOKEN_MARGIN_MS = 5 * 60 * 1000;
/** Longest wait for the sign-in answer, in milliseconds. */
const SIGN_IN_TIMEOUT_MS = 30 * 1000;
/** Longest run of one jsign call, in milliseconds; a large installer takes well under a minute. */
const JSIGN_TIMEOUT_MS = 5 * 60 * 1000;
/** The only variables jsign is started with, so no credential of the build reaches it. */
const CHILD_ENV = ['PATH', 'HOME', 'JAVA_HOME', 'TMPDIR', 'TEMP', 'TMP', 'LANG', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'SystemRoot'];

/**
 * The signing settings found in `env`, or undefined when none of the required values is set.
 * Throws, naming the missing variables, when only some are set. The endpoint is reduced to its
 * host name, so a full address is accepted too.
 */
function signingSettings(env = process.env) {
  const value = (name) => (env[name] || '').trim();
  const missing = REQUIRED.filter((name) => !value(name));
  if (missing.length === REQUIRED.length) return undefined;
  if (missing.length > 0) {
    throw new Error(`Windows signing is only partly set up; missing: ${missing.join(', ')}`);
  }
  return {
    tenantId: value('AZURE_TENANT_ID'),
    clientId: value('AZURE_CLIENT_ID'),
    clientSecret: value('AZURE_CLIENT_SECRET'),
    endpoint: value('MESHWORK_WIN_SIGN_ENDPOINT').replace(/^https?:\/\//i, '').replace(/\/.*$/, ''),
    account: value('MESHWORK_WIN_SIGN_ACCOUNT'),
    profile: value('MESHWORK_WIN_SIGN_PROFILE'),
    publisher: value('MESHWORK_WIN_PUBLISHER') || undefined,
  };
}

/**
 * The jsign arguments that sign `file` in place with a SHA-256 digest and a trusted timestamp.
 * The timestamp matters because the certificates are short-lived: without it the signature
 * stops being valid when the certificate expires.
 */
function jsignArgs(settings, file, { name, site } = {}) {
  const args = [
    '--storetype', 'TRUSTEDSIGNING',
    '--keystore', settings.endpoint,
    '--storepass', `env:${TOKEN_VARIABLE}`,
    '--alias', `${settings.account}/${settings.profile}`,
    '--alg', 'SHA-256',
    '--tsaurl', TIMESTAMP_URL,
    '--tsmode', 'RFC3161',
    '--tsretries', '3',
  ];
  if (name) args.push('--name', name);
  if (site) args.push('--url', site);
  args.push(file);
  return args;
}

let cachedToken;

/**
 * An access token for the signing service, reused until it is close to expiring. The pending
 * request is what is kept, so files signed at the same moment share one sign-in; a failed
 * request is forgotten, so the next file tries again.
 */
function accessToken(settings, now = Date.now()) {
  if (cachedToken && cachedToken.expiresAt - TOKEN_MARGIN_MS > now) return cachedToken.value;
  const entry = { expiresAt: Infinity, value: undefined };
  entry.value = requestToken(settings).then(
    ({ token, lifetimeMs }) => {
      entry.expiresAt = now + lifetimeMs;
      return token;
    },
    (error) => {
      if (cachedToken === entry) cachedToken = undefined;
      throw error;
    },
  );
  cachedToken = entry;
  return entry.value;
}

/** Asks the sign-in service for a token with the app registration's own credentials. */
async function requestToken(settings) {
  let response;
  try {
    response = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(settings.tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: settings.clientId,
        client_secret: settings.clientSecret,
        scope: TOKEN_SCOPE,
      }),
      signal: AbortSignal.timeout(SIGN_IN_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error('Windows signing: could not reach the sign-in service', { cause: error });
  }
  const body = (await response.json().catch(() => null)) ?? {};
  if (!response.ok || typeof body.access_token !== 'string') {
    const reason = body.error_description || body.error || `HTTP ${response.status}`;
    throw new Error(`Windows signing: the sign-in for the signing service was refused: ${reason}`);
  }
  return { token: body.access_token, lifetimeMs: Number(body.expires_in || 0) * 1000 };
}

/** Runs jsign and resolves when it ends with success; rejects with its output otherwise. */
function runJsign(args, token) {
  return new Promise((resolve, reject) => {
    const child = spawn('jsign', args, {
      env: { ...Object.fromEntries(CHILD_ENV.filter((key) => key in process.env).map((key) => [key, process.env[key]])), [TOKEN_VARIABLE]: token },
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: JSIGN_TIMEOUT_MS,
      killSignal: 'SIGKILL',
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', (error) => {
      reject(error.code === 'ENOENT' ? new Error('Windows signing: the jsign command was not found; install it first') : error);
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      // Only the first lines: the rest is a stack trace. A null code means it was stopped for running too long.
      else reject(new Error(`Windows signing: jsign failed (${code ?? 'timed out'}): ${output.trim().split(/\r?\n/).slice(0, 3).join(' | ')}`));
    });
  });
}

/**
 * The electron-builder signing hook. `configuration.path` is the file to sign; it is signed in
 * place. Does nothing for a second pass over the same file (`isNest`), since one SHA-256
 * signature is all that is wanted; the packaging config asks for a single pass anyway.
 */
async function sign(configuration) {
  if (configuration.isNest) return;
  const settings = signingSettings();
  if (!settings) throw new Error('Windows signing was asked for but is not set up');
  const token = await accessToken(settings);
  await runJsign(jsignArgs(settings, configuration.path, { name: configuration.name, site: configuration.site }), token);
}

/**
 * Whether the Windows executable at `file` carries a signature: its header names a certificate
 * table that is not empty. Says nothing about who signed it or whether the signature is valid.
 * Returns false for anything that is not a Windows executable.
 */
function isSigned(file) {
  const header = Buffer.alloc(4096);
  const fd = fs.openSync(file, 'r');
  let length;
  try {
    length = fs.readSync(fd, header, 0, header.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (length < 0x40 || header.toString('latin1', 0, 2) !== 'MZ') return false;
  const pe = header.readUInt32LE(0x3c);
  const optional = pe + 24;
  if (optional + 2 > length || header.toString('latin1', pe, pe + 4) !== 'PE\0\0') return false;
  const magic = header.readUInt16LE(optional);
  // The data directories start 96 bytes into a 32-bit optional header and 112 into a 64-bit one.
  const directories = magic === 0x10b ? optional + 96 : magic === 0x20b ? optional + 112 : -1;
  // The certificate table is the fifth directory; each one is an address and a size.
  const entry = directories + 4 * 8;
  if (directories < 0 || entry + 8 > length) return false;
  return header.readUInt32LE(entry) !== 0 && header.readUInt32LE(entry + 4) !== 0;
}

module.exports = sign;
module.exports.default = sign;
module.exports.signingSettings = signingSettings;
module.exports.jsignArgs = jsignArgs;
module.exports.isSigned = isSigned;
