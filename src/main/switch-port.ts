/**
 * Listening side of the switch port finder: the session, and the capture of each system it runs
 * on, in `switch-port/`. macOS outside the App Sandbox and Windows can capture.
 */
export { clearLeftovers, SwitchPortListener, switchPortStatus, switchPortSupported } from './switch-port/listener';
export { captureFolder, ethernetInterfaces, linkStates, listenerCommand, wiredPorts, type ListenerOptions, type WiredPort } from './switch-port/mac';
export {
  captureToken,
  launcherEnvironment,
  newWindowsOutput,
  readWindowsLines,
  takeWindowsLines,
  windowsBootstrap,
  windowsCaptureFolder,
  windowsLauncher,
  windowsListenerScript,
  windowsListing,
  type WindowsAdapter,
  type WindowsLine,
  type WindowsListenerOptions,
  type WindowsListing,
  type WindowsOutput,
} from './switch-port/windows';
