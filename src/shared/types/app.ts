/** The app itself: its version and how updates reach it. */

export interface AppInfo {
  platform: NodeJS.Platform;
  version: string;
  /** True when the window is drawn without a graphics card (remote desktop, some virtual machines). */
  lowGraphics?: boolean;
}

/** How new versions arrive: downloaded in the background, or only announced. */
export type UpdateMode = 'auto' | 'notify';

/** Where the update check stands, as shown in Settings and the update banner. */
export type UpdateState =
  | { kind: 'idle' }
  | { kind: 'unsupported'; reason: string }
  | { kind: 'checking' }
  | { kind: 'current'; checkedAt: string }
  | { kind: 'available'; version: string }
  | { kind: 'downloading'; version: string; percent: number }
  | { kind: 'ready'; version: string }
  | { kind: 'error'; message: string };

export interface UpdateStatus {
  mode: UpdateMode;
  /** Sends the anonymous usage count (install id, app version, operating system) with each check. */
  usageCount: boolean;
  /** The first-run notice about update checks and the usage count was dismissed. */
  noticeSeen: boolean;
  /** Set once after the app has updated: the previous version (when known) and the running one. */
  whatsNew: { from?: string; to: string } | null;
  state: UpdateState;
  /** Mac App Store build: new versions and their installation come from the App Store, and no usage count is sent. */
  appStore?: boolean;
}
