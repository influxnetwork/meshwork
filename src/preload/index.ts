import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { BridgeApi } from '@shared/ipc/bridge';
import type { ScanEvent, ScanSettings, UpdateStatus } from '@shared/types';
import type { TraceEvent } from '@shared/diagnose';
import type { SwitchPortEvent } from '@shared/switch-port';
import { CHANNEL } from '@shared/ipc/channels';

const api: BridgeApi = {
  app: {
    info: () => ipcRenderer.invoke(CHANNEL.app.info),
    openAcknowledgements: () => ipcRenderer.invoke(CHANNEL.app.openAcknowledgements),
    openLocalNetworkSettings: () => ipcRenderer.invoke(CHANNEL.app.openLocalNetworkSettings),
    copyText: (text: string) => ipcRenderer.invoke(CHANNEL.app.copyText, text),
    openLicense: () => ipcRenderer.invoke(CHANNEL.app.openLicense),
  },
  updates: {
    status: () => ipcRenderer.invoke(CHANNEL.updates.status),
    check: () => ipcRenderer.invoke(CHANNEL.updates.check),
    download: () => ipcRenderer.invoke(CHANNEL.updates.download),
    install: () => ipcRenderer.invoke(CHANNEL.updates.install),
    setMode: (mode: string) => ipcRenderer.invoke(CHANNEL.updates.setMode, mode),
    setUsageCount: (on: boolean) => ipcRenderer.invoke(CHANNEL.updates.setUsageCount, on),
    dismissNotice: () => ipcRenderer.invoke(CHANNEL.updates.dismissNotice),
    dismissWhatsNew: () => ipcRenderer.invoke(CHANNEL.updates.dismissWhatsNew),
    onStatus: (listener: (status: UpdateStatus) => void) => {
      const handler = (_e: IpcRendererEvent, status: UpdateStatus) => listener(status);
      ipcRenderer.on(CHANNEL.updates.status, handler);
      return () => ipcRenderer.removeListener(CHANNEL.updates.status, handler);
    },
  },
  scan: {
    localTargets: () => ipcRenderer.invoke(CHANNEL.scan.localTargets),
    parseTargets: (text: string) => ipcRenderer.invoke(CHANNEL.scan.parseTargets, text),
    start: (settings: ScanSettings) => ipcRenderer.invoke(CHANNEL.scan.start, settings),
    cancel: (runId: string) => ipcRenderer.invoke(CHANNEL.scan.cancel, runId),
    onEvent: (listener: (event: ScanEvent) => void) => {
      const handler = (_e: IpcRendererEvent, event: ScanEvent) => listener(event);
      ipcRenderer.on(CHANNEL.scan.event, handler);
      return () => ipcRenderer.removeListener(CHANNEL.scan.event, handler);
    },
  },
  inventory: {
    list: () => ipcRenderer.invoke(CHANNEL.inventory.list),
    remove: (id: string) => ipcRenderer.invoke(CHANNEL.inventory.remove, id),
    clear: () => ipcRenderer.invoke(CHANNEL.inventory.clear),
    runs: () => ipcRenderer.invoke(CHANNEL.inventory.runs),
    networks: () => ipcRenderer.invoke(CHANNEL.inventory.networks),
    renameNetwork: (id: string, name: string) => ipcRenderer.invoke(CHANNEL.inventory.renameNetwork, id, name),
    removeNetwork: (id: string) => ipcRenderer.invoke(CHANNEL.inventory.removeNetwork, id),
    removeRun: (id: string) => ipcRenderer.invoke(CHANNEL.inventory.removeRun, id),
    exportCsv: (ids?: string[]) => ipcRenderer.invoke(CHANNEL.inventory.exportCsv, ids),
  },
  wifi: {
    scan: () => ipcRenderer.invoke(CHANNEL.wifi.scan),
    authorize: () => ipcRenderer.invoke(CHANNEL.wifi.authorize),
    openLocationSettings: () => ipcRenderer.invoke(CHANNEL.wifi.openLocationSettings),
  },
  report: {
    pdf: (html: string, suggestedName: string, mode: 'save' | 'preview') => ipcRenderer.invoke(CHANNEL.report.pdf, html, suggestedName, mode),
    show: (path: string) => ipcRenderer.invoke(CHANNEL.report.show, path),
  },
  map: {
    saveImage: (dataUrl: string, suggestedName: string) => ipcRenderer.invoke(CHANNEL.map.saveImage, dataUrl, suggestedName),
    saveCsv: (csv: string, suggestedName: string) => ipcRenderer.invoke(CHANNEL.map.saveCsv, csv, suggestedName),
  },
  snmp: {
    settings: (networkId: string) => ipcRenderer.invoke(CHANNEL.snmp.settings, networkId),
    choose: (networkId: string, credentialIds: string[]) => ipcRenderer.invoke(CHANNEL.snmp.choose, networkId, credentialIds),
    read: (networkId: string) => ipcRenderer.invoke(CHANNEL.snmp.read, networkId),
    snapshot: (networkId: string) => ipcRenderer.invoke(CHANNEL.snmp.snapshot, networkId),
    traffic: (networkId: string) => ipcRenderer.invoke(CHANNEL.snmp.traffic, networkId),
  },
  credentials: {
    list: () => ipcRenderer.invoke(CHANNEL.credentials.list),
    add: (entry: { label: string; community: string; tryEverywhere: boolean; networkId?: string }) => ipcRenderer.invoke(CHANNEL.credentials.add, entry),
    rename: (id: string, label: string) => ipcRenderer.invoke(CHANNEL.credentials.rename, id, label),
    setTryEverywhere: (id: string, on: boolean) => ipcRenderer.invoke(CHANNEL.credentials.setTryEverywhere, id, on),
    remove: (id: string) => ipcRenderer.invoke(CHANNEL.credentials.remove, id),
  },
  vendors: {
    status: () => ipcRenderer.invoke(CHANNEL.vendors.status),
    update: () => ipcRenderer.invoke(CHANNEL.vendors.update),
    setAutoCheck: (every: string) => ipcRenderer.invoke(CHANNEL.vendors.setAutoCheck, every),
  },
  zabbix: {
    status: () => ipcRenderer.invoke(CHANNEL.zabbix.status),
    save: (input: { endpoint: string; token?: string }) => ipcRenderer.invoke(CHANNEL.zabbix.save, input),
    remove: () => ipcRenderer.invoke(CHANNEL.zabbix.remove),
    snapshot: () => ipcRenderer.invoke(CHANNEL.zabbix.snapshot),
  },
  actions: {
    ssh: (ip: string, user: string) => ipcRenderer.invoke(CHANNEL.actions.ssh, ip, user),
    web: (ip: string, secure: boolean) => ipcRenderer.invoke(CHANNEL.actions.web, ip, secure),
    remoteDesktop: (ip: string) => ipcRenderer.invoke(CHANNEL.actions.remoteDesktop, ip),
    ping: (ip: string) => ipcRenderer.invoke(CHANNEL.actions.ping, ip),
  },
  diagnose: {
    local: () => ipcRenderer.invoke(CHANNEL.diagnose.local),
    gateway: (ip: string) => ipcRenderer.invoke(CHANNEL.diagnose.gateway, ip),
    dns: (servers: string[]) => ipcRenderer.invoke(CHANNEL.diagnose.dns, servers),
    internet: () => ipcRenderer.invoke(CHANNEL.diagnose.internet),
    publicAddress: () => ipcRenderer.invoke(CHANNEL.diagnose.publicAddress),
    service: (target: string) => ipcRenderer.invoke(CHANNEL.diagnose.service, target),
    trace: (id: string, target: string) => ipcRenderer.invoke(CHANNEL.diagnose.trace, id, target),
    cancelTrace: (id: string) => ipcRenderer.invoke(CHANNEL.diagnose.cancelTrace, id),
    pingOnce: (target: string) => ipcRenderer.invoke(CHANNEL.diagnose.pingOnce, target),
    ports: (host: string, ports: string) => ipcRenderer.invoke(CHANNEL.diagnose.ports, host, ports),
    dnsLookup: (name: string, type: string) => ipcRenderer.invoke(CHANNEL.diagnose.dnsLookup, name, type),
    mtu: (target: string) => ipcRenderer.invoke(CHANNEL.diagnose.mtu, target),
    dhcp: () => ipcRenderer.invoke(CHANNEL.diagnose.dhcp),
    onTrace: (listener: (event: TraceEvent) => void) => {
      const handler = (_e: IpcRendererEvent, event: TraceEvent) => listener(event);
      ipcRenderer.on(CHANNEL.diagnose.traceEvent, handler);
      return () => ipcRenderer.removeListener(CHANNEL.diagnose.traceEvent, handler);
    },
    switchPortStatus: () => ipcRenderer.invoke(CHANNEL.diagnose.switchPortStatus),
    switchPortStart: () => ipcRenderer.invoke(CHANNEL.diagnose.switchPortStart),
    switchPortStop: () => ipcRenderer.invoke(CHANNEL.diagnose.switchPortStop),
    onSwitchPort: (listener: (event: SwitchPortEvent) => void) => {
      const handler = (_e: IpcRendererEvent, event: SwitchPortEvent) => listener(event);
      ipcRenderer.on(CHANNEL.diagnose.switchPortEvent, handler);
      return () => ipcRenderer.removeListener(CHANNEL.diagnose.switchPortEvent, handler);
    },
  },
};

contextBridge.exposeInMainWorld('api', api);
contextBridge.exposeInMainWorld('menu', {
  onCommand: (listener: (command: string) => void) => {
    const handler = (_e: IpcRendererEvent, command: string) => listener(command);
    ipcRenderer.on(CHANNEL.menu.command, handler);
    return () => ipcRenderer.removeListener(CHANNEL.menu.command, handler);
  },
});
