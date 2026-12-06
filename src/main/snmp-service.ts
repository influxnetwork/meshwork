/** The SNMP reading of a network: the reading of its managed devices, each with the credential it answers to, and the traffic on their ports. */
import type { GearDevice, GearSnapshot, PortTraffic } from '@shared/types';
import { addressMacs, uniqueGear } from '@shared/gear';
import { VendorDb } from '../node/vendor-db';
import { Semaphore } from '../node/probes';
import type { Inventory } from './inventory';
import { readCounters } from './snmp';
import { readWithCandidates, type Candidate } from './snmp-candidates';
import type { CredentialService } from './snmp-credentials';
import { advanceTraffic, missedTraffic, type DeviceTraffic } from './snmp-parse';
import { vendorDbPath } from './vendors';

/** Most devices whose traffic counters are read at the same time. */
const TRAFFIC_READS_AT_ONCE = 16;

/** Learned addresses carry their manufacturer, so devices missing from the inventory still have a name. */
function nameLearned(devices: GearDevice[], vendors: VendorDb): void {
  for (const d of devices) {
    for (const f of d.fdb) {
      const v = vendors.lookup(f.mac);
      if (v) f.vendor = v;
    }
  }
}

/** The traffic state of one device after reading the counters of its ports that are up. Each reading carries its own time. */
async function sampleDevice(d: GearDevice, secret: string | undefined, prev?: DeviceTraffic): Promise<DeviceTraffic | undefined> {
  try {
    if (!secret) return missedTraffic(prev);
    const values = await readCounters(d.ip, secret, d.interfaces.filter((i) => i.up).map((i) => i.ifIndex));
    return advanceTraffic(prev, { at: Date.now(), values });
  } catch {
    // A device that missed this sample shows no traffic until it answers again.
    return missedTraffic(prev);
  }
}

/** What the SNMP service gives. There is one for the app: its traffic counters are shared by everything that reads. */
export type SnmpService = ReturnType<typeof createSnmpService>;

/**
 * The community to read each device of a network with: the one it answered to at its last
 * reading. A device with none remembered is read with the network's first candidate.
 */
function communityByDevice(candidates: Candidate[], remembered: ReadonlyMap<string, string>): (ip: string) => string | undefined {
  const byId = new Map(candidates.map((c) => [c.id, c.community]));
  return (ip) => byId.get(remembered.get(ip) ?? '') ?? candidates[0]?.community;
}

/** `credentials` gives the candidates of a network; which one each device answers to is remembered in the inventory. */
export function createSnmpService(inventory: Inventory, credentials: CredentialService) {
  /** Traffic state per network, then per device address, to turn the next counter reading into rates. */
  const counters = new Map<string, Map<string, DeviceTraffic>>();

  /**
   * Reads a network's managed devices, stores the reading and fills MAC addresses into the
   * inventory. `only` limits the reading to those addresses (the gear found last time).
   */
  const readSnmp = async (id: string, only?: string[]): Promise<GearSnapshot> => {
    const candidates = credentials.candidates(id);
    const network = inventory.networks().find((n) => n.id === id);
    const ips = new Set(only ?? inventory.list().filter((a) => a.networkId === id).map((a) => a.ip));
    if (!only && network?.gatewayIp) ips.add(network.gatewayIp);
    const reading = await readWithCandidates([...ips], candidates, inventory.credentials.remembered(id));
    const devices = uniqueGear(reading.devices);
    const vendors = VendorDb.fromFile(vendorDbPath());
    nameLearned(devices, vendors);
    // The devices read know the MAC address behind many addresses (their ARP tables, their own
    // interfaces, what their neighbours announced), which a scan of a remote network cannot see:
    // fill those into the inventory, with the vendor.
    const macsFilled = inventory.fillMacs(
      id,
      [...addressMacs(devices)].map(([ip, mac]) => ({ ip, mac, vendor: vendors.lookup(mac) })),
    );
    const snapshot: GearSnapshot = { networkId: id, collectedAt: new Date().toISOString(), probed: ips.size, devices, macsFilled };
    if (only) {
      // A partial reading keeps the stored entries of devices that did not answer this time, and an
      // empty one keeps the stored reading whole: the map still needs it.
      const answered = new Set(devices.map((d) => d.ip));
      const kept = inventory.gearSnapshot(id)?.devices.filter((d) => !answered.has(d.ip)) ?? [];
      if (devices.length) inventory.saveGearSnapshot({ ...snapshot, devices: uniqueGear([...devices, ...kept]), probed: answered.size + kept.length });
    } else {
      inventory.saveGearSnapshot(snapshot);
    }
    inventory.credentials.remember(id, reading.answered);
    counters.delete(id);
    return snapshot;
  };

  /** The traffic on the ports of a network's managed devices, from the counters read now and those read last time. */
  const readTraffic = async (id: string): Promise<PortTraffic[]> => {
    const snapshot = inventory.gearSnapshot(id);
    if (!snapshot?.devices.length) return [];
    const communityOf = communityByDevice(credentials.candidates(id), inventory.credentials.remembered(id));
    const before = counters.get(id) ?? new Map<string, DeviceTraffic>();
    const states = new Map<string, DeviceTraffic>();
    // Devices are read side by side, a few at a time; each reading carries its own time, so slow
    // answers do not skew rates.
    const slots = new Semaphore(TRAFFIC_READS_AT_ONCE);
    const sample = async (d: GearDevice) => {
      const state = await sampleDevice(d, communityOf(d.ip), before.get(d.ip));
      if (state) states.set(d.ip, state);
    };
    await Promise.all(snapshot.devices.map((d) => slots.run(() => sample(d))));
    counters.set(id, states);
    const out: PortTraffic[] = [];
    for (const [ip, state] of states) for (const [ifIndex, r] of state.rates) out.push({ ip, ifIndex, ...r });
    return out;
  };

  return { readSnmp, readTraffic };
}
