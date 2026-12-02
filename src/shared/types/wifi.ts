/** Wi-Fi networks seen in a survey and the connection of this computer. */

export type WifiBand = '2.4' | '5' | '6';

export interface WifiChannel {
  number: number;
  band?: WifiBand;
  /** Channel width in MHz. */
  width?: number;
}

/** One access point (BSSID) seen in a Wi-Fi scan. */
export interface WifiNetwork {
  /** Network name; absent for hidden networks or without Location access on macOS. */
  ssid?: string;
  bssid?: string;
  vendor?: string;
  /** Signal strength in dBm. */
  rssi: number;
  noise?: number;
  channel?: WifiChannel;
  security: string[];
  /** Supported 802.11 modes, newest first: be, ax, ac, n, a, g, b. */
  phy: string[];
  /** Wi-Fi generation: 4 (n), 5 (ac), 6 (ax), 7 (be). */
  generation?: number;
}

export interface WifiConnection {
  interface: string;
  ssid?: string;
  bssid?: string;
  vendor?: string;
  rssi: number;
  noise?: number;
  channel?: WifiChannel;
  txRateMbps?: number;
  phy?: string;
  generation?: number;
  security?: string;
}

/** Location access, which macOS (and Windows 11) require before naming Wi-Fi networks. */
export type WifiLocation = 'authorized' | 'denied' | 'restricted' | 'not-determined' | 'not-required' | 'unknown';

export interface WifiReport {
  platform: string;
  scannedAt: string; // ISO 8601 UTC
  location: WifiLocation;
  poweredOn: boolean;
  connection?: WifiConnection;
  networks: WifiNetwork[];
  error?: string;
}
