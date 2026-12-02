/**
 * Capture side of the switch port finder on Windows.
 *
 * Capturing frames needs administrator rights, so one script runs behind the system's elevation
 * prompt. It opens a capture session of the system on the wired adapters, limited to the addresses
 * LLDP and CDP are sent to, has the session write what it captured to its file every second, and
 * copies each new frame and each change of the cable as a line of text into a file this process
 * reads as it grows.
 *
 * What runs elevated is built so that nothing an ordinary program of the same user can prepare is
 * ever run or written through:
 * - the script is in the app's folder, and the short command that starts it, which travels encoded
 *   on the command line, runs it only when its bytes have the hash the command carries;
 * - modules and programs are taken from the system's own folders only;
 * - every value placed into the script is checked first, and the one path among them travels
 *   encoded, never inside quotes;
 * - it writes only inside a folder it creates itself under the system's own temporary folder,
 *   created already closed to everyone but administrators, with read access for the one user who
 *   asked, and it goes on only when that folder is the one it created and is empty;
 * - in the app's folder it only looks whether the `run` file is still there.
 * It ends on its own when the app removes that file, when the app is no longer running, after a
 * fixed time, or when more frames arrive than a switch ever sends; it removes its session, its two
 * files and its folder as it ends, and folders an earlier run left behind when it starts. The
 * system allows one capture session at a time; one left by an earlier run is removed first.
 */
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { MAX_DEVICES, readFrom, type CaptureEvent, type CapturePlatform, type CaptureRequest, type PortFrame } from './capture';

const CAPTURE_PREFIX = 'switch-port-capture-';
const SESSION_NAME = 'MeshworkSwitchPort';
const SCRIPT_FILE = 'listen.ps1';
/** Where LLDP and CDP are sent: the CDP address and the three LLDP ones. */
const ADDRESSES = ['01-00-0c-cc-cc-cc', '01-80-c2-00-00-0e', '01-80-c2-00-00-03', '01-80-c2-00-00-00'];
/** Longest encoded command handed to the elevation prompt, in characters. */
const MAX_ENCODED = 6000;
/** Exit code of the launcher when the elevation prompt was refused: the system's "cancelled by the user". */
const CANCELLED = 1223;
/** Exit codes of the script for the ways it refuses to go on, and what each means. */
const REFUSALS: Record<number, string> = {
  4: 'The folder for the capture could not be made safely.',
  5: 'The listening script was changed before it ran.',
  6: 'More announcements arrived than a switch sends. Listening stopped.',
};
/** How long the list of wired adapters is used before it is asked for again. */
const ADAPTERS_FOR_MS = 20_000;
/** Longest frame taken from a line, in bytes: an announcement fits in one ordinary frame. */
const MAX_FRAME = 2048;
/** Most frames one session passes on, and most it looks at, passed on or not. */
const MAX_FRAMES = 5000;
const MAX_EXAMINED = 20_000;

/** The folder of the system. What the environment says is taken only when it has the usual shape; the environment is not trusted to name any other place. */
const systemRoot = () => (/^[A-Za-z]:\\Windows$/i.test(process.env.SystemRoot ?? '') ? (process.env.SystemRoot as string) : 'C:\\Windows');
const system32 = () => join(systemRoot(), 'System32');
const powershellHome = () => join(system32(), 'WindowsPowerShell', 'v1.0');
const powershell = () => join(powershellHome(), 'powershell.exe');

/** What of the app's environment the launcher is given: enough to run, with programs and modules found in the system's folders only. */
const KEPT = ['SystemRoot', 'windir', 'SystemDrive', 'ComSpec', 'TEMP', 'TMP', 'USERPROFILE', 'USERNAME', 'USERDOMAIN', 'LOCALAPPDATA', 'APPDATA', 'ProgramData', 'PATHEXT', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS'];
export function launcherEnvironment(from: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of KEPT) if (from[key] !== undefined) env[key] = from[key];
  // The shell keeps a record of the modules it has looked at under the user's own folders, which any program of the user can write to: it is told to keep none.
  return { ...env, SystemRoot: systemRoot(), windir: systemRoot(), Path: system32(), PSModulePath: join(powershellHome(), 'Modules'), PSModuleAnalysisCachePath: 'nul', PSDisableModuleAnalysisCacheCleanup: '1' };
}

/** A new name for one session's capture folder: 32 random hexadecimal digits. Nothing relies on it staying unknown: a folder of that name made by anyone else is told apart by its owner. */
export function captureToken(): string {
  return randomBytes(16).toString('hex');
}

/** The folder the script creates for a token, under the system's own temporary folder. */
export function windowsCaptureFolder(token: string, root = systemRoot()): string {
  return `${root}\\Temp\\${CAPTURE_PREFIX}${token}`;
}

export interface WindowsListenerOptions extends CaptureRequest {
  /** From `captureToken`: names the folder the script creates, fills and removes. */
  token: string;
  /** Security identifier of the user who asked: the one user who may read what is captured. */
  reader: string;
}

/** Refuses a value that does not have the shape the script expects of it. */
function checkListenerOptions(o: WindowsListenerOptions): void {
  if (!/^[A-Za-z]:\\/.test(o.dir) || /\p{Cc}/u.test(o.dir) || o.dir.length > 1000) throw new Error('Unsafe listener folder');
  if (!/^[0-9a-f]{32}$/.test(o.token)) throw new Error('Unsafe capture folder');
  if (!/^S-1-(5-21|12-1)(-\d{1,10}){4}$/.test(o.reader)) throw new Error('Unsafe user identifier');
  if (!Number.isInteger(o.appPid) || o.appPid <= 0) throw new Error('Invalid process');
  if (!Number.isInteger(o.seconds) || o.seconds < 1 || o.seconds > 3600) throw new Error('Invalid duration');
}

/** The first lines of the script: only the system's own modules and programs are used from here on. */
const SYSTEM_ONLY = [
  "$ErrorActionPreference = 'Stop'",
  '$sys = [Environment]::SystemDirectory',
  // Set without calling any command, so no command is looked for before the places to look in are these.
  "[Environment]::SetEnvironmentVariable('PSModulePath', [IO.Path]::Combine($PSHOME, 'Modules'), 'Process')",
  "[Environment]::SetEnvironmentVariable('Path', $sys, 'Process')",
  'Import-Module Microsoft.PowerShell.Management, Microsoft.PowerShell.Utility, Microsoft.PowerShell.Diagnostics, NetAdapter, NetEventPacketCapture',
  "$logman = [IO.Path]::Combine($sys, 'logman.exe')",
  "$admins = New-Object System.Security.Principal.SecurityIdentifier 'S-1-5-32-544'",
];

/**
 * The lines that create the capture folder: closed to everyone but administrators and the system
 * from the moment it exists, owned by the administrators, readable by `$reader`. A folder that was
 * already there keeps its own owner, so it is told apart and nothing is done in it.
 */
const MAKE_FOLDER = [
  '$security = New-Object System.Security.AccessControl.DirectorySecurity',
  '$security.SetAccessRuleProtection($true, $false)',
  '$security.SetOwner($admins)',
  "$inherit = [System.Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'",
  "foreach ($who in @($admins, (New-Object System.Security.Principal.SecurityIdentifier 'S-1-5-18'))) { $security.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($who, 'FullControl', $inherit, 'None', 'Allow'))) }",
  "$security.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($reader, 'ReadAndExecute', $inherit, 'None', 'Allow')))",
  'if (Test-Path -LiteralPath $dir) { exit 4 }',
  '[IO.Directory]::CreateDirectory($dir, $security) | Out-Null',
  '$made = [IO.Directory]::GetAccessControl($dir)',
  'if ($made.GetOwner([System.Security.Principal.SecurityIdentifier]) -ne $admins -or -not $made.AreAccessRulesProtected -or @([IO.Directory]::GetFileSystemEntries($dir)).Count -ne 0) { exit 4 }',
  // A link to another place is not a folder of this script.
  'if ([IO.File]::GetAttributes($dir) -band [IO.FileAttributes]::ReparsePoint) { exit 4 }',
];

/**
 * The lines that remove a capture folder: only a real folder owned by the administrators, which
 * no ordinary program can make; its two files by name, then the folder only if nothing else is in it.
 */
const REMOVE_FOLDER = [
  'function Remove-Capture([string]$folder) {',
  '  try {',
  '    if ([IO.File]::GetAttributes($folder) -band [IO.FileAttributes]::ReparsePoint) { return }',
  '    if ([IO.Directory]::GetAccessControl($folder).GetOwner([System.Security.Principal.SecurityIdentifier]) -ne $admins) { return }',
  "    foreach ($file in @('out.txt', 'capture.etl')) { [IO.File]::Delete([IO.Path]::Combine($folder, $file)) }",
  '    [IO.Directory]::Delete($folder)',
  '  } catch { }',
  '}',
];

/**
 * The lines that keep the capture on the wired adapters there are: which ones those are, whether
 * any has a link, and the opening of the capture session on them, anew each time they change.
 */
const WATCH_ADAPTERS = [
  `function Wired { @(Get-NetAdapter -Physical | Where-Object { $_.InterfaceType -eq 6 -and $_.PhysicalMediaType -notmatch '802\\.11|Wireless|BlueTooth' } | Sort-Object ifIndex | Select-Object -First ${MAX_DEVICES}) }`,
  "function Names($adapters) { ($adapters | ForEach-Object { $_.ifIndex }) -join ',' }",
  // This computer announces itself on the cable too: its own frames are not what is looked for.
  "function Own { @(Get-NetAdapter | ForEach-Object { ($_.MacAddress -replace '[^0-9A-Fa-f]', '').ToLower() }) }",
  // Tells each adapter whose cable went in or came out since the last look; one taken out of the computer counts as its cable out.
  'function Tell-Cables($adapters) {',
  '  $now = @{}',
  "  foreach ($a in $adapters) { $now[[int]$a.ifIndex] = ($a.Status -eq 'Up') }",
  '  foreach ($k in @($cable.Keys)) { if (-not $now.ContainsKey($k)) { if ($cable[$k]) { $down[$k] = Now; Put ("L " + (Now) + " " + $k + " 0") }; $cable.Remove($k) } }',
  '  foreach ($k in @($now.Keys)) { if (-not $cable.ContainsKey($k) -or $cable[$k] -ne $now[$k]) { if (-not $now[$k]) { $down[$k] = Now }; Put ("L " + (Now) + " " + $k + " " + [int]$now[$k]); $cable[$k] = $now[$k] } }',
  '}',
  'function Listen($adapters) {',
  // The folder is looked at again each time the capture is opened in it: still a real folder, still the administrators'.
  "  if (([IO.File]::GetAttributes($dir) -band [IO.FileAttributes]::ReparsePoint) -or [IO.Directory]::GetAccessControl($dir).GetOwner([System.Security.Principal.SecurityIdentifier]) -ne $admins) { throw 'The folder of the capture was changed.' }",
  '  Get-NetEventSession -Name $name -ErrorAction SilentlyContinue | ForEach-Object { Stop-NetEventSession -Name $name -ErrorAction SilentlyContinue; Remove-NetEventSession -Name $name -ErrorAction SilentlyContinue }',
  '  try { [IO.File]::Delete($etl) } catch { }',
  "  if (@($adapters).Count -eq 0) { return '' }",
  '  New-NetEventSession -Name $name -LocalFilePath $etl -CaptureMode SaveToFile -MaxFileSize 4 -TraceBufferSize 8 | Out-Null',
  `  Add-NetEventPacketCaptureProvider -SessionName $name -TruncationLength 0 -CaptureType Physical -LinkLayerAddress ${ADDRESSES.map((a) => `'${a}'`).join(', ')} | Out-Null`,
  '  foreach ($a in $adapters) { Add-NetEventNetworkAdapter -Name $a.Name -PromiscuousMode $true | Out-Null }',
  '  Start-NetEventSession -Name $name',
  // What was captured reaches the file every second, so it can be read while the session runs.
  '  & $logman update trace $name -ets -ft 1 | Out-Null',
  '  return (Names $adapters)',
  '}',
];

/** The lines that copy each frame not yet passed on to the output: not this computer's own, not spanning tree, not from before the cable was last out. */
const FORWARD_NEW_FRAMES = [
  '    foreach ($e in $events) {',
  // An event is known by the moment it was captured, whatever order the file gives them in.
  '      if (-not $seen.Add($e.TimeCreated.Ticks)) { continue }',
  '      $examined++',
  '      $bytes = $null',
  '      $index = 0',
  '      try { $v = $e.GetPropertyValues($selector); $index = [int]$v[0]; $bytes = [byte[]]$v[1] } catch { foreach ($p in $e.Properties) { if ($p.Value -is [byte[]]) { $bytes = $p.Value } } }',
  `      if (-not $bytes -or $bytes.Length -lt 14 -or $bytes.Length -gt ${MAX_FRAME}) { continue }`,
  '      $at = [DateTimeOffset]::new($e.TimeCreated).ToUnixTimeMilliseconds()',
  // Captured before the cable of its adapter came out: it belongs to another link.
  '      if ($down.ContainsKey($index) -and $at -lt $down[$index]) { continue }',
  "      $hex = [BitConverter]::ToString($bytes).Replace('-', '').ToLower()",
  '      if ($own -contains $hex.Substring(12, 12)) { continue }',
  // The bridge address LLDP may use is also where spanning tree is sent, every two seconds: only LLDP is kept from it.
  "      if ($hex.StartsWith('0180c2') -and @('88cc', '8100', '88a8') -notcontains $hex.Substring(24, 4)) { continue }",
  '      Put ("F " + $at + " " + $index + " " + $hex)',
  '      $forwarded++',
  '    }',
];

/**
 * PowerShell script run with administrator rights. Every value placed into it is checked first,
 * because the script runs elevated; the app's folder, the one value that is not a number or a
 * plain identifier, travels encoded and is never part of the script's text.
 */
export function windowsListenerScript(o: WindowsListenerOptions): string {
  checkListenerOptions(o);
  return [
    ...SYSTEM_ONLY,
    `$run = Join-Path ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(o.dir, 'utf8').toString('base64')}'))) 'run'`,
    "$temp = Join-Path ([Environment]::GetFolderPath('Windows')) 'Temp'",
    `$dir = Join-Path $temp '${CAPTURE_PREFIX}${o.token}'`,
    `$reader = New-Object System.Security.Principal.SecurityIdentifier '${o.reader}'`,
    `$name = '${SESSION_NAME}'`,
    // Asked to stop while the prompt was up: nothing is started.
    'if (-not (Test-Path -LiteralPath $run)) { exit 0 }',
    ...REMOVE_FOLDER,
    // Folders an earlier run could not remove, a day old or more.
    `Get-ChildItem -LiteralPath $temp -Directory -Filter '${CAPTURE_PREFIX}*' -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^${CAPTURE_PREFIX}[0-9a-f]{32}$' -and $_.LastWriteTime -lt (Get-Date).AddDays(-1) -and -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) } | ForEach-Object { Remove-Capture $_.FullName }`,
    ...MAKE_FOLDER,
    "$etl = Join-Path $dir 'capture.etl'",
    "$out = Join-Path $dir 'out.txt'",
    '$utf8 = New-Object System.Text.UTF8Encoding $false',
    'function Put([string]$line) { [IO.File]::AppendAllText($out, $line + "`n", $utf8) }',
    'function Now { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }',
    ...WATCH_ADAPTERS,
    '$code = 0',
    'try {',
    `  $selector = New-Object System.Diagnostics.Eventing.Reader.EventLogPropertySelector (,[string[]]@("Event/EventData/Data[@Name='MiniportIfIndex']", "Event/EventData/Data[@Name='Fragment']"))`,
    "  $seen = New-Object 'System.Collections.Generic.HashSet[long]'",
    '  $forwarded = 0',
    '  $examined = 0',
    '  $cable = @{}',
    '  $down = @{}',
    // The state of the cable is told before the start, so the app knows it from the first moment.
    '  $wired = Wired',
    '  $watching = Listen $wired',
    '  $own = Own',
    '  Tell-Cables $wired',
    '  Put ("S " + (Now))',
    '  $restarts = 0',
    `  $end = (Get-Date).AddSeconds(${o.seconds})`,
    `  while ((Test-Path -LiteralPath $run) -and (Get-Process -Id ${o.appPid} -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $end)) {`,
    '    $wired = Wired',
    // An adapter plugged in or taken out while listening: the capture is opened again on the ones there are now.
    "    if ((Names $wired) -ne $watching) { $restarts++; if ($restarts -gt 40) { throw 'The network adapters keep changing.' }; $watching = Listen $wired; $own = Own; $seen.Clear() }",
    '    Tell-Cables $wired',
    '    $events = @()',
    "    if ($watching) { try { $events = @(Get-WinEvent -Path $etl -Oldest -FilterXPath '*[System[EventID=1001]]' -ErrorAction Stop) } catch { } }",
    ...FORWARD_NEW_FRAMES,
    `    if ($forwarded -ge ${MAX_FRAMES} -or $examined -ge ${MAX_EXAMINED}) { $code = 6; break }`,
    '    Start-Sleep -Milliseconds 400',
    '  }',
    "} catch { try { Put (\"E \" + ($_.Exception.Message -replace '\\s+', ' ')) } catch { }; $code = 3 }",
    'finally {',
    '  Stop-NetEventSession -Name $name -ErrorAction SilentlyContinue',
    '  Remove-NetEventSession -Name $name -ErrorAction SilentlyContinue',
    // Leaves the app a moment to read the last lines.
    '  Start-Sleep -Milliseconds 700',
    '  Remove-Capture $dir',
    '}',
    'exit $code',
  ].join('\n');
}

/**
 * The short script that runs elevated first: it reads the listening script from the app's folder
 * once, and runs what it read only when its hash is the one given here. A file changed after the
 * app wrote it is never run.
 */
export function windowsBootstrap(scriptPath: string, script: string): string {
  if (!/^[A-Za-z]:\\/.test(scriptPath) || /\p{Cc}/u.test(scriptPath)) throw new Error('Unsafe script path');
  const hash = createHash('sha256').update(Buffer.from(script, 'utf8')).digest('hex');
  // Kept short: it travels on a command line. It calls no command before the script it runs has said where commands are looked for.
  return [
    "$ErrorActionPreference='Stop'",
    "[Environment]::SetEnvironmentVariable('PSModulePath',[IO.Path]::Combine($PSHOME,'Modules'),'Process')",
    "[Environment]::SetEnvironmentVariable('PSModuleAnalysisCachePath','nul','Process')",
    `$b=[IO.File]::ReadAllBytes([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(scriptPath, 'utf8').toString('base64')}')))`,
    `if([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)).Replace('-','') -ne '${hash}'){exit 5}`,
    '&([scriptblock]::Create([Text.Encoding]::UTF8.GetString($b)))',
  ].join('\n');
}

/**
 * The command an ordinary PowerShell runs to start a script elevated and wait for it. It ends
 * with the script's exit code, or with the system's "cancelled" code when the prompt was refused.
 */
export function windowsLauncher(elevated: string, shell = powershell()): string {
  if (!/^[A-Za-z]:\\[A-Za-z0-9 _.()\\-]+$/.test(shell)) throw new Error('Unsafe shell path');
  const encoded = Buffer.from(elevated, 'utf16le').toString('base64');
  if (encoded.length > MAX_ENCODED) throw new Error('The command for the elevation prompt is too long');
  const folder = shell.slice(0, shell.lastIndexOf('\\'));
  return [
    "$ErrorActionPreference = 'Stop'",
    '$start = New-Object System.Diagnostics.ProcessStartInfo',
    `$start.FileName = '${shell}'`,
    `$start.WorkingDirectory = '${folder}'`,
    // Hidden is asked of the system that starts it and of the shell itself, so its console is not drawn even for a moment.
    `$start.Arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand ${encoded}'`,
    "$start.Verb = 'runas'",
    '$start.UseShellExecute = $true',
    "$start.WindowStyle = 'Hidden'",
    'try { $p = [System.Diagnostics.Process]::Start($start) }',
    'catch {',
    // A refused prompt comes as an error of the system with this code, whatever language its message is in.
    '  $n = 0',
    '  $x = $_.Exception',
    '  while ($x) { if ($x -is [System.ComponentModel.Win32Exception]) { $n = $x.NativeErrorCode }; $x = $x.InnerException }',
    `  if ($n -eq ${CANCELLED}) { exit ${CANCELLED} }`,
    '  [Console]::Error.WriteLine($_.Exception.Message)',
    '  exit 1',
    '}',
    '$p.WaitForExit()',
    '$c = 0',
    'try { $c = [int]$p.ExitCode } catch { }',
    'exit $c',
  ].join('\n');
}

/** One thing the script's output says, in the order it said them. */
export type WindowsLine = { kind: 'started' } | Extract<CaptureEvent, { kind: 'link' }> | { kind: 'frame'; frame: PortFrame } | { kind: 'error'; message: string };

/**
 * Reads complete lines of the script's output: `S <ms>` once the session runs, `L <ms> <interface
 * index> <0|1>` for the cable of one adapter, `F <ms> <interface index> <hex>` for a frame and
 * `E <text>` for a failure. A line that
 * is none of these, or whose values are not of the expected shape, is left out.
 */
export function readWindowsLines(text: string): WindowsLine[] {
  const out: WindowsLine[] = [];
  for (const line of text.split('\n')) {
    const frame = /^F (\d{1,16}) (\d{1,6}) ((?:[0-9a-f]{2}){14,2048})\r?$/.exec(line);
    const link = /^L (\d{1,16}) (\d{1,6}) ([01])\r?$/.exec(line);
    if (frame) out.push({ kind: 'frame', frame: { at: Number(frame[1]), device: frame[2] as string, frame: Uint8Array.from(Buffer.from(frame[3] as string, 'hex')) } });
    else if (link) out.push({ kind: 'link', at: Number(link[1]), device: link[2] as string, linked: link[3] === '1' });
    else if (/^S \d{1,16}\r?$/.test(line)) out.push({ kind: 'started' });
    else if (line.startsWith('E ')) {
      const message = line.slice(2).replace(/\p{Cc}/gu, ' ').trim().slice(0, 300);
      if (message) out.push({ kind: 'error', message });
    }
  }
  return out;
}

export interface WindowsAdapter {
  /** Interface index, as text: the name the capture knows the adapter by. */
  index: string;
  /** Name the system shows for the adapter. */
  name: string;
}

/** What the listing says: the wired adapters, and who is asking. */
export interface WindowsListing {
  adapters: WindowsAdapter[];
  /** Security identifier of the user the app runs as. */
  user?: string;
}

/** The command that lists who is asking and the wired adapters, one per line with tabs between: `U`, the identifier; `A`, the index and the name. */
const LISTING_COMMAND = [
  // Names can hold letters outside the system's own code page.
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  '"U`t" + [Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
  "Get-NetAdapter -Physical | Where-Object { $_.InterfaceType -eq 6 -and $_.PhysicalMediaType -notmatch '802\\.11|Wireless|BlueTooth' } | ForEach-Object { \"A`t$($_.ifIndex)`t$($_.Name)\" }",
].join('; ');

/** Who is asking and the wired adapters, from the output of the listing. */
export function windowsListing(text: string): WindowsListing {
  const out: WindowsListing = { adapters: [] };
  for (const line of text.split('\n')) {
    const adapter = /^A\t(\d{1,6})\t(.+?)\r?$/.exec(line);
    const user = /^U\t(S-[0-9-]{5,180})\r?$/.exec(line);
    if (adapter) out.adapters.push({ index: adapter[1] as string, name: adapter[2] as string });
    else if (user) out.user = user[1];
  }
  return out;
}

let known: { at: number; listing: WindowsListing } | undefined;
let asking: Promise<WindowsListing> | undefined;

/** Asks the system who is asking and for its wired adapters. Starting PowerShell takes seconds, so one answer is used for a while; a failed try is not kept. */
function askListing(): Promise<WindowsListing> {
  asking ??= new Promise<WindowsListing>((resolve) => {
    execFile(powershell(), ['-NoProfile', '-NonInteractive', '-Command', LISTING_COMMAND], { timeout: 15_000, encoding: 'utf8', windowsHide: true, env: launcherEnvironment(), cwd: system32() }, (err, stdout) => {
      asking = undefined;
      if (err) return resolve(known?.listing ?? { adapters: [] });
      known = { at: Date.now(), listing: windowsListing(stdout) };
      resolve(known.listing);
    });
  });
  return asking;
}

/** What the output of the script has said so far, and what of it the session has not been given yet. */
export interface WindowsOutput {
  started: boolean;
  /** Which adapters have a cable in, by interface index. */
  up: Map<string, boolean>;
  /** The cables and the frames told since the session last asked, in order. */
  pending: CaptureEvent[];
  error?: string;
}

export const newWindowsOutput = (): WindowsOutput => ({ started: false, up: new Map(), pending: [] });

/** Takes in lines of the output, in the order they were written. */
export function takeWindowsLines(o: WindowsOutput, lines: WindowsLine[]): void {
  for (const line of lines) {
    if (line.kind === 'started') o.started = true;
    else if (line.kind === 'error') o.error = line.message;
    else {
      if (line.kind === 'link') o.up.set(line.device, line.linked);
      o.pending.push(line);
    }
  }
}

/** A capture on Windows: where the script writes, how it is started, and how far its output was read. */
interface WindowsCapture {
  captureDir: string;
  command: string;
  offset: number;
  decoder: StringDecoder;
  /** The end of the output read so far that is not yet a whole line. */
  rest: string;
  output: WindowsOutput;
}

/** Reads what the script's output gained since the last poll into the capture. */
function poll(capture: WindowsCapture): void {
  let chunk: Buffer;
  try {
    chunk = readFrom(join(capture.captureDir, 'out.txt'), capture.offset);
  } catch {
    // Not there yet, or removed when the script ended.
    return;
  }
  if (!chunk.length) return;
  capture.offset += chunk.length;
  const text = capture.rest + capture.decoder.write(chunk);
  const whole = text.lastIndexOf('\n') + 1;
  capture.rest = text.slice(whole).slice(-2 * MAX_FRAME - 64);
  takeWindowsLines(capture.output, readWindowsLines(text.slice(0, whole)));
}

export const windowsCapture: CapturePlatform<WindowsCapture> = {
  async wired(wait) {
    // The system's answer takes seconds, so it is waited for only by a session about to start that has none yet, or
    // none that names an adapter; otherwise what is known is told, and the system is asked behind the scenes when that is old. The
    // privileged side looks for the adapters itself as it listens, so an adapter missing here is not missed there.
    const lacking = !known?.listing.adapters.length || !known.listing.user;
    if (lacking && wait) await askListing();
    else if (lacking || Date.now() - (known?.at ?? 0) > ADAPTERS_FOR_MS) void askListing();
    const listing = known?.listing ?? { adapters: [] };
    // An adapter with no link is not among the interfaces the system reports as up.
    const up = new Set(Object.keys(networkInterfaces()));
    return { all: listing.adapters.map((a) => a.index), active: listing.adapters.filter((a) => up.has(a.name)).map((a) => a.index) };
  },
  prepare(request) {
    const reader = known?.listing.user;
    if (!reader) throw new Error('Could not tell which user is asking.');
    const token = captureToken();
    const script = windowsListenerScript({ ...request, token, reader });
    const scriptPath = join(request.dir, SCRIPT_FILE);
    writeFileSync(scriptPath, script, 'utf8');
    const command = windowsLauncher(windowsBootstrap(scriptPath, script));
    return { captureDir: windowsCaptureFolder(token), command, offset: 0, decoder: new StringDecoder('utf8'), rest: '', output: newWindowsOutput() };
  },
  // The elevation prompt is the system's own and takes no text from the app.
  launch: (capture) => spawn(powershell(), ['-NoProfile', '-NonInteractive', '-Command', capture.command], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, env: launcherEnvironment(), cwd: system32() }),
  started(capture) {
    poll(capture);
    return capture.output.started;
  },
  events(capture) {
    poll(capture);
    return capture.output.pending.splice(0);
  },
  declined: (_stderr, exitCode) => exitCode === CANCELLED,
  failure: (capture, text, exitCode) => capture.output.error ?? (exitCode !== null ? REFUSALS[exitCode] : undefined) ?? (text.trim().split('\n').pop()?.trim().slice(0, 300) || undefined),
};
