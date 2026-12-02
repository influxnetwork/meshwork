/** The MAC vendor database and its updates. */

/** State of the MAC vendor (OUI) database in use. */
/** How often the app looks for newer IEEE vendor lists on its own. */
export type VendorAutoCheck = 'daily' | 'weekly' | 'monthly' | 'off';

export interface VendorDbStatus {
  source: 'bundled' | 'downloaded';
  autoCheck: VendorAutoCheck;
  version: string;
  prefixes: number;
  updatedAt?: string; // ISO 8601 UTC, when a downloaded copy was installed
  lastCheckAt?: string; // ISO 8601 UTC
}

export interface VendorDbUpdateResult {
  updated: boolean;
  status: VendorDbStatus;
  message: string;
  /** True when devices in the inventory got a vendor from the new data. */
  inventoryChanged?: boolean;
}
