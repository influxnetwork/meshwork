/** Handlers of the tests of this computer's connection and of the tools that test one target. */
import { ipcMain, type BrowserWindow } from 'electron';
import { isTraceTarget, parseServiceTarget, type DhcpCheckResult, type DhcpOfferResult, type DnsRecordType } from '@shared/diagnose';
import type { GearSnapshot } from '@shared/types';
import { CHANNEL } from '@shared/ipc/channels';
import { VendorDb } from '../../node/vendor-db';
import { inSubnet, subnetOf } from '../../node/interfaces';
import { readArpTable } from '../../node/probes';
import { findDhcpServers } from '../dhcp';
import { locateServers } from '../dhcp-locate';
import { checkDns, checkGateway, checkInternet, checkLocal, checkService, localLink, publicAddress } from '../diagnose';
import { cancelTrace, checkPorts, dnsLookup, pathMtu, pingOnce, startTrace } from '../diagnose-tools';
import type { Inventory } from '../inventory';
import { vendorDbPath } from '../vendors';
import { assertIp } from './validate';

/** What the handlers read and ask. */
interface DiagnoseDeps {
  getWindow: () => BrowserWindow | undefined;
  inventory: Inventory;
  /** Reads a network's managed devices; `only` limits the reading to those addresses. */
  readSnmp: (networkId: string, only?: string[]) => Promise<GearSnapshot>;
  /** True when the network has an SNMP credential to read with. */
  snmpReady: (networkId: string) => boolean;
}

/** Looks for DHCP servers; when more than one answers, looks for each on the managed switches, when SNMP is set up. */
async function checkDhcp({ inventory, readSnmp, snmpReady }: Omit<DiagnoseDeps, 'getWindow'>): Promise<DhcpCheckResult> {
  const link = await localLink();
  const result = await findDhcpServers(link.address);
  const db = VendorDb.fromFile(vendorDbPath());
  const subnet = link.address && link.prefix !== undefined ? subnetOf(link.address, link.prefix) : undefined;
  const offers: DhcpOfferResult[] = result.offers.map((o) => ({
    ...o,
    vendor: o.mac ? db.lookup(o.mac) : undefined,
    otherSubnet: subnet ? !inSubnet(o.server, subnet) : undefined,
  }));
  // More than one server: look for each one on the managed switches, when SNMP is set up.
  let locate: DhcpCheckResult['locate'];
  if (offers.length > 1) {
    locate = await locateServers({ inventory, readSnmp, snmpReady, vendors: () => VendorDb.fromFile(vendorDbPath()), localArp: readArpTable }, offers, link).catch((err: unknown) => ({ status: 'failed' as const, error: err instanceof Error ? err.message : String(err) }));
  }
  return { ...result, offers, locate };
}

export function registerDiagnose({ getWindow, inventory, readSnmp, snmpReady }: DiagnoseDeps): void {
  ipcMain.handle(CHANNEL.diagnose.local, async () => {
    const link = await localLink();
    return { link, step: checkLocal(link) };
  });
  ipcMain.handle(CHANNEL.diagnose.gateway, (_e, ip: unknown) => checkGateway(assertIp(ip)));
  ipcMain.handle(CHANNEL.diagnose.dns, (_e, servers: unknown) => {
    const list = Array.isArray(servers) ? servers.filter((x): x is string => typeof x === 'string' && /^[0-9a-fA-F.:]{2,45}$/.test(x)).slice(0, 3) : [];
    return checkDns(list);
  });
  ipcMain.handle(CHANNEL.diagnose.internet, () => checkInternet());
  ipcMain.handle(CHANNEL.diagnose.publicAddress, () => publicAddress());
  ipcMain.handle(CHANNEL.diagnose.service, (_e, text: unknown) => {
    const target = typeof text === 'string' ? parseServiceTarget(text) : undefined;
    if (!target) throw new Error('Enter a host name, an IP address, host:port or a web address.');
    return checkService(target);
  });
  ipcMain.handle(CHANNEL.diagnose.trace, (_e, id: unknown, target: unknown) => {
    const t = typeof target === 'string' ? target.trim() : '';
    if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) throw new Error('Invalid trace id');
    if (!isTraceTarget(t)) throw new Error('Enter an IPv4 address or a host name.');
    startTrace(id, t, (event) => getWindow()?.webContents.send(CHANNEL.diagnose.traceEvent, event));
  });
  ipcMain.handle(CHANNEL.diagnose.pingOnce, (_e, target: unknown) => {
    const t = typeof target === 'string' ? target.trim() : '';
    if (!isTraceTarget(t)) throw new Error('Enter an IPv4 address or a host name.');
    return pingOnce(t);
  });
  ipcMain.handle(CHANNEL.diagnose.ports, (_e, host: unknown, ports: unknown) => {
    const h = typeof host === 'string' ? host.trim() : '';
    if (!isTraceTarget(h)) throw new Error('Enter an IPv4 address or a host name.');
    if (typeof ports !== 'string' || ports.length > 2000) throw new Error('Enter ports such as 22, 80, 443 or 5060-5070.');
    return checkPorts(h, ports);
  });
  ipcMain.handle(CHANNEL.diagnose.dnsLookup, (_e, name: unknown, type: unknown) => {
    const n = typeof name === 'string' ? name.trim().replace(/\.$/, '') : '';
    if (!isTraceTarget(n)) throw new Error('Enter a host name or an IPv4 address.');
    const t = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'PTR'].includes(String(type)) ? (type as DnsRecordType) : 'A';
    return dnsLookup(n, t);
  });
  ipcMain.handle(CHANNEL.diagnose.mtu, (_e, target: unknown) => {
    const t = typeof target === 'string' ? target.trim() : '';
    if (!isTraceTarget(t)) throw new Error('Enter an IPv4 address or a host name.');
    return pathMtu(t);
  });
  ipcMain.handle(CHANNEL.diagnose.dhcp, () => checkDhcp({ inventory, readSnmp, snmpReady }));
  ipcMain.handle(CHANNEL.diagnose.cancelTrace, (_e, id: unknown) => cancelTrace(String(id)));
}
