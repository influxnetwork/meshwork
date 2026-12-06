/** What the managed devices of a network say over SNMP: the last reading, reading them again and their live traffic. */
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { GearSnapshot, SnmpSettings } from '@shared/types';
import { cleanError, useStore } from '../store';
import { TRAFFIC_EVERY_MS } from './constants';
import { scanAddedDevices } from '@shared/read-after-scan';

/** Bits per second by port ("ip|ifIndex"). */
type Traffic = Map<string, number>;

/**
 * The SNMP settings and the last reading of a network, loaded when the network is shown, and
 * `readGear`, which reads its devices again and tells the outcome. Of two readings under way the
 * one asked last is kept, and a reading that ends after another network is shown is dropped.
 */
export function useGear(networkId: string | undefined) {
  const toast = useStore((s) => s.toast);
  const [snmp, setSnmp] = useState<SnmpSettings>({ configured: false, chosen: [] });
  const [gear, setGear] = useState<GearSnapshot | null>(null);
  const [reading, setReading] = useState(false);
  const [traffic, setTraffic] = useState<Traffic>(new Map());
  /** Counts the readings asked and the networks shown: a reading is kept while its number is still the last. */
  const asked = useRef(0);

  useEffect(() => {
    asked.current += 1;
    setReading(false);
    if (!networkId) return;
    setTraffic(new Map());
    let alive = true;
    void Promise.all([window.api.snmp.settings(networkId), window.api.snmp.snapshot(networkId)]).then(([settings, snapshot]) => {
      if (!alive) return;
      setSnmp(settings);
      setGear(snapshot);
    });
    return () => {
      alive = false;
    };
  }, [networkId]);

  const readGear = useCallback(async () => {
    if (!networkId) return;
    const mine = ++asked.current;
    setReading(true);
    try {
      const snapshot = await window.api.snmp.read(networkId);
      if (asked.current !== mine) return;
      setGear(snapshot);
      setTraffic(new Map());
      // The inventory shows what the reading tells of its devices (type, system, name, MAC address): reload it.
      // A list that fails to reload keeps what it showed: the reading itself went well.
      if (snapshot.devices.length) await useStore.getState().load().catch(() => undefined);
      const ports = snapshot.devices.reduce((n, d) => n + d.fdb.length, 0);
      const filled = snapshot.macsFilled ? ` ${snapshot.macsFilled} devices got their MAC address and vendor.` : '';
      toast(
        snapshot.devices.length ? 'success' : 'error',
        snapshot.devices.length
          ? `Read ${snapshot.devices.length} managed ${snapshot.devices.length === 1 ? 'device' : 'devices'}: ${ports} addresses on their ports.${filled}`
          : `None of the ${snapshot.probed} devices answered SNMP with the credentials of this network.`,
      );
    } catch (err) {
      if (asked.current === mine) toast('error', cleanError(err));
    } finally {
      if (asked.current === mine) setReading(false);
    }
  }, [networkId, toast]);

  return { snmp, setSnmp, gear, reading, readGear, traffic, setTraffic };
}

/**
 * Reads the managed devices again when a scan ends with new devices in the network shown, while
 * SNMP is set up for it: a switch found by scanning one more network is read without being asked.
 */
export function useReadAfterScan(networkId: string | undefined, configured: boolean, readGear: () => Promise<void>): void {
  useEffect(() => {
    if (!networkId || !configured) return;
    return useStore.subscribe((now, before) => {
      if (scanAddedDevices(before.scan, now.scan, networkId)) void readGear();
    });
  }, [networkId, configured, readGear]);
}

/** Live traffic: port counters are sampled every few seconds while the map is open and `on`. */
export function useLiveTraffic(on: boolean, networkId: string | undefined, gear: GearSnapshot | null, setTraffic: Dispatch<SetStateAction<Traffic>>): void {
  useEffect(() => {
    if (!on || !networkId) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The next sample is scheduled once this one ends, so a slow network never has two in flight.
    const sample = async () => {
      try {
        const rates = await window.api.snmp.traffic(networkId);
        if (alive && rates.length) setTraffic(new Map(rates.map((r) => [`${r.ip}|${r.ifIndex}`, r.inBps + r.outBps])));
      } catch {
        // A missed sample keeps the previous rates; the next one retries.
      }
      if (alive) timer = setTimeout(() => void sample(), TRAFFIC_EVERY_MS);
    };
    void sample();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [on, networkId, gear, setTraffic]);
}
