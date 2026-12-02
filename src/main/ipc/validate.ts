/** Checks on what the renderer sends, before any of it is used. */
import type { ScanSettings } from '@shared/types';
import { parsePortList } from '../../node/ports';
import { describeTargets, isIpv4 } from '../../node/targets';

/** Decodes a PNG (base64) or SVG (URL-encoded) data URL produced by the map export. */
export function decodeImage(dataUrl: unknown): { ext: 'png' | 'svg'; data: Buffer | string } | undefined {
  if (typeof dataUrl !== 'string' || dataUrl.length > 80 * 1024 * 1024) return undefined;
  const png = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (png) return { ext: 'png', data: Buffer.from(png[1] as string, 'base64') };
  const svg = /^data:image\/svg\+xml;charset=utf-8,(.*)$/s.exec(dataUrl);
  if (svg) return { ext: 'svg', data: decodeURIComponent(svg[1] as string) };
  return undefined;
}

export function assertIp(ip: unknown): string {
  if (typeof ip !== 'string' || !isIpv4(ip)) throw new Error('Invalid IPv4 address');
  return ip;
}

export function assertSshUser(user: unknown): string {
  if (typeof user !== 'string' || !/^[A-Za-z0-9._][A-Za-z0-9._-]{0,63}$/.test(user)) throw new Error('Invalid SSH user name');
  return user;
}

export function validateSettings(input: unknown): ScanSettings {
  const s = input as Partial<ScanSettings>;
  if (!s || typeof s.targets !== 'string' || s.targets.length > 10_000) throw new Error('Invalid targets');
  if (!['top', 'all', 'custom', 'none'].includes(String(s.portProfile))) throw new Error('Invalid port profile');
  if (!['cautious', 'balanced', 'aggressive'].includes(String(s.timing))) throw new Error('Invalid timing');
  const customPorts = typeof s.customPorts === 'string' ? s.customPorts : '';
  if (s.portProfile === 'custom') parsePortList(customPorts);
  const parsed = describeTargets(s.targets);
  if (parsed.errors.length) throw new Error(parsed.errors[0]);
  if (!parsed.count) throw new Error('Add at least one IP address, range or CIDR block.');
  if (parsed.tooLarge) throw new Error('That range is too large for one scan.');
  return {
    targets: s.targets,
    portProfile: s.portProfile as ScanSettings['portProfile'],
    customPorts,
    timing: s.timing as ScanSettings['timing'],
    resolveNames: s.resolveNames !== false,
    intoNetwork: typeof s.intoNetwork === 'string' && /^[\w-]{1,64}$/.test(s.intoNetwork) ? s.intoNetwork : undefined,
  };
}
