import { classifyHost, type HostClassification } from '@shared/fingerprint';
import type { DiscoveredHost } from '@shared/types';

export type Classification = HostClassification;

/**
 * Guesses device type and OS from open ports, MAC vendor, names and TTL, with the device
 * fingerprint rules. Every rule that fires adds its reason so the UI can explain the guess.
 */
export function classify(host: DiscoveredHost, gatewayIps: string[] = []): Classification {
  return classifyHost(host, gatewayIps);
}
