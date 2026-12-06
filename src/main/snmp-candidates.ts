/**
 * Reading a network whose devices do not all answer to the same SNMP credential. Each device is
 * asked with the credential it answered to before; a device not read before, or one that stopped
 * answering to its own, is asked with every candidate at once, so the wait is that of one
 * credential. The full reading of a device is made only with the credential it answered to.
 */
import type { GearDevice } from '@shared/types';
import { pooled, probe, readGear } from './snmp';

/** Most addresses asked at the same time; each may be asked with every candidate at once. */
const ADDRESSES_AT_ONCE = 16;
/** Most questions waiting for an answer at the same time: with many candidates, fewer addresses are asked at once. */
const QUESTIONS_AT_ONCE = 32;
/** Most devices read in full at the same time, as when a network has one credential. */
const READS_AT_ONCE = 4;

/** A credential a reading may use: the id the caller knows it by, and its community in clear. */
export interface Candidate {
  id: string;
  community: string;
}

/** The devices read, in the order of the addresses asked, and the candidate each one answered to. */
export interface CandidateReading {
  devices: GearDevice[];
  /** Address to candidate id. */
  answered: Map<string, string>;
}

/**
 * The candidate the address answers to, or undefined when it answers none. `knownId` is the one
 * it answered to before: it is asked alone first, and the others only if it gives no answer. Of
 * several that answer, the first in the order of `candidates` is given.
 */
export async function answeringCandidate(ip: string, candidates: Candidate[], knownId?: string): Promise<Candidate | undefined> {
  const known = candidates.find((c) => c.id === knownId);
  if (known && (await probe(ip, known.community))) return known;
  const others = candidates.filter((c) => c !== known);
  const answers = await Promise.all(others.map((c) => probe(ip, c.community)));
  return others.find((_, i) => answers[i]);
}

/** Finds the candidate each address answers to and reads the devices that answer one. */
export async function readWithCandidates(ips: string[], candidates: Candidate[], known: ReadonlyMap<string, string>): Promise<CandidateReading> {
  const answered = new Map<string, string>();
  if (!candidates.length || !ips.length) return { devices: [], answered };
  const addressesAtOnce = Math.max(1, Math.min(ADDRESSES_AT_ONCE, Math.floor(QUESTIONS_AT_ONCE / candidates.length)));
  const found = await pooled(ips, addressesAtOnce, (ip) => answeringCandidate(ip, candidates, known.get(ip)));
  const readable = ips.flatMap((ip, i) => (found[i] ? [{ ip, candidate: found[i] }] : []));
  for (const { ip, candidate } of readable) answered.set(ip, candidate.id);
  const devices = await pooled(readable, READS_AT_ONCE, ({ ip, candidate }) => readGear(ip, candidate.community));
  return { devices, answered };
}
