/** What a device is and how serious a finding about it is. */

export type Severity = 'low' | 'medium' | 'high';

/** Every device type, for code that checks values coming from data files. */
export const DEVICE_TYPES = [
  'router',
  'switch',
  'firewall',
  'ap',
  'server',
  'computer',
  'laptop',
  'phone',
  'tablet',
  'printer',
  'camera',
  'tv',
  'storage',
  'ups',
  'iot',
  'vm',
  'unknown',
] as const;

export type DeviceType = (typeof DEVICE_TYPES)[number];
