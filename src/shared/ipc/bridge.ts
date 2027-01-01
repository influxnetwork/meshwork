/** The contract between the renderer and the main process: what the preload script exposes as `window.api`. */
import type { DhcpCheckResult, CheckStep, DnsLookup, DnsRecordType, LocalLink, MtuResult, PortCheck, PublicAddress, TraceEvent } from '../diagnose';
import type { SwitchPortEvent, SwitchPortStatus } from '../switch-port';
import type { ScanSettings } from '../types/scan';
import type { Network, Asset } from '../types/inventory';
import type { ScanSummary, ScanEvent } from '../types/scan-run';
import type { WifiLocation, WifiReport } from '../types/wifi';
import type { SnmpSettings, SnmpCredential, GearSnapshot, PortTraffic } from '../types/gear';
import type { LocalTarget, TargetParseResult, PingResult } from '../types/targets';
import type { VendorAutoCheck, VendorDbStatus, VendorDbUpdateResult } from '../types/vendors';
import type { AppInfo, UpdateMode, UpdateStatus } from '../types/app';
import type { DeviceType } from '../types/device';
import type { ImportSummary } from '../import-devices';

/** Manual edits a user can save on a single inventory device. */
export interface AssetPatch {
  type?: DeviceType;
  hostname?: string;
  location?: string;
  notes?: string;
}

/** API exposed to the renderer through the preload bridge. */
export interface BridgeApi {
  app: {
    info(): Promise<AppInfo>;
    /** Opens the list of third-party licences shipped with the app. */
    openAcknowledgements(): Promise<void>;
    openLocalNetworkSettings(): Promise<void>;
    /** Puts plain text on the system clipboard. */
    copyText(text: string): Promise<void>;
    /** Opens the licence terms of the app itself. */
    openLicense(): Promise<void>;
  };
  updates: {
    status(): Promise<UpdateStatus>;
    check(): Promise<UpdateStatus>;
    download(): Promise<void>;
    /** Quits, installs the downloaded version and starts it again. */
    install(): Promise<void>;
    setMode(mode: UpdateMode): Promise<UpdateStatus>;
    setUsageCount(on: boolean): Promise<UpdateStatus>;
    dismissNotice(): Promise<UpdateStatus>;
    dismissWhatsNew(): Promise<UpdateStatus>;
    onStatus(listener: (status: UpdateStatus) => void): () => void;
  };
  scan: {
    localTargets(): Promise<LocalTarget[]>;
    parseTargets(text: string): Promise<TargetParseResult>;
    start(settings: ScanSettings): Promise<{ runId: string }>;
    cancel(runId: string): Promise<void>;
    onEvent(listener: (event: ScanEvent) => void): () => void;
  };
  inventory: {
    list(): Promise<Asset[]>;
    remove(id: string): Promise<void>;
    clear(): Promise<void>;
    runs(): Promise<ScanSummary[]>;
    networks(): Promise<Network[]>;
    renameNetwork(id: string, name: string): Promise<Network>;
    /** Deletes a network with its devices and scan history. */
    removeNetwork(id: string): Promise<void>;
    /** Removes one scan from the recent scans list; devices and networks are kept. */
    removeRun(id: string): Promise<void>;
    exportCsv(ids?: string[]): Promise<string | null>;
    /** Opens a CSV or JSON file and merges device metadata into the inventory. */
    importFile(networkId?: string): Promise<ImportSummary | null>;
    /** Applies manual metadata edits (type, hostname, location, notes) to one asset. */
    updateAsset(id: string, patch: AssetPatch): Promise<Asset>;
  };
  wifi: {
    scan(): Promise<WifiReport>;
    /** Asks for Location access; resolves with the resulting state. */
    authorize(): Promise<WifiLocation>;
    openLocationSettings(): Promise<void>;
  };
  report: {
    /**
     * Prints a report (a full HTML document) to PDF. save: asks where to save it and resolves with
     * the path, or null if cancelled. preview: opens it in the system's PDF viewer.
     */
    pdf(html: string, suggestedName: string, mode: 'save' | 'preview'): Promise<string | null>;
    /** Shows a saved report in Finder or Explorer. */
    show(path: string): Promise<void>;
  };
  map: {
    /** Asks where to save an exported map image (PNG or SVG data URL); resolves with the path, or null if cancelled. */
    saveImage(dataUrl: string, suggestedName: string): Promise<string | null>;
    /** Saves a CSV list of devices and where they are connected; resolves with the path, or null. */
    saveCsv(csv: string, suggestedName: string): Promise<string | null>;
  };
  snmp: {
    settings(networkId: string): Promise<SnmpSettings>;
    /** Replaces the credentials chosen for a network; an empty list leaves it with none. */
    choose(networkId: string, credentialIds: string[]): Promise<SnmpSettings>;
    /** Asks every device of the network over SNMP and stores what the answering devices report. */
    read(networkId: string): Promise<GearSnapshot>;
    snapshot(networkId: string): Promise<GearSnapshot | null>;
    /** Port traffic on the network's managed devices since the previous call. */
    traffic(networkId: string): Promise<PortTraffic[]>;
  };
  /** The saved SNMP credentials. Their communities stay in the main process, encrypted with the system key store. */
  credentials: {
    list(): Promise<SnmpCredential[]>;
    /** Saves a credential and, when `networkId` is given, chooses it for that network too. */
    add(entry: { label: string; community: string; tryEverywhere: boolean; networkId?: string }): Promise<SnmpCredential>;
    rename(id: string, label: string): Promise<SnmpCredential[]>;
    /** Sets whether the credential is tried on every network, including those it was not chosen for. */
    setTryEverywhere(id: string, on: boolean): Promise<SnmpCredential[]>;
    /** Removes a credential; the networks that used it are left without it. */
    remove(id: string): Promise<SnmpCredential[]>;
  };
  vendors: {
    status(): Promise<VendorDbStatus>;
    update(): Promise<VendorDbUpdateResult>;
    setAutoCheck(every: VendorAutoCheck): Promise<VendorDbStatus>;
  };
  actions: {
    /** Opens ssh://user@ip in the system's default SSH handler. */
    ssh(ip: string, user: string): Promise<void>;
    web(ip: string, secure: boolean): Promise<void>;
    remoteDesktop(ip: string): Promise<void>;
    ping(ip: string): Promise<PingResult>;
  };
  diagnose: {
    /** This computer's connection and the first step of the connectivity check. */
    local(): Promise<{ link: LocalLink; step: CheckStep }>;
    gateway(ip: string): Promise<CheckStep>;
    dns(servers: string[]): Promise<CheckStep>;
    internet(): Promise<CheckStep>;
    /** Public IPv4/IPv6 addresses and reverse name; undefined without an answer. */
    publicAddress(): Promise<PublicAddress | undefined>;
    /** Checks one service the customer relies on: a host, host:port or web address. */
    service(target: string): Promise<CheckStep>;
    /** Starts a traceroute; progress arrives through onTrace. */
    trace(id: string, target: string): Promise<void>;
    cancelTrace(id: string): Promise<void>;
    /** One echo request, for the live ping chart. */
    pingOnce(target: string): Promise<{ alive: boolean; rttMs?: number }>;
    /** Connects to each listed port ("22, 80, 443" or "5060-5070") of one host. */
    ports(host: string, ports: string): Promise<PortCheck>;
    /** Looks a name up (or an address, in reverse) on the network's DNS servers and a public one. */
    dnsLookup(name: string, type: DnsRecordType): Promise<DnsLookup>;
    /** Largest packet that reaches the target without being fragmented. */
    mtu(target: string): Promise<MtuResult>;
    /** Asks for an address (without taking one) and lists every DHCP server that offers. */
    dhcp(): Promise<DhcpCheckResult>;
    onTrace(listener: (event: TraceEvent) => void): () => void;
    /** Whether this build can listen on the wired port, and whether that port has a link. */
    switchPortStatus(): Promise<SwitchPortStatus>;
    /** Asks for administrator rights and listens for switch announcements; progress arrives through onSwitchPort. */
    switchPortStart(): Promise<void>;
    switchPortStop(): Promise<void>;
    onSwitchPort(listener: (event: SwitchPortEvent) => void): () => void;
  };
}
