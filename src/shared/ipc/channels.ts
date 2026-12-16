/**
 * Names of the channels between the renderer and the main process, written once: the preload
 * script and the main process both take them from here, so the two ends cannot name a channel
 * differently.
 */
export const CHANNEL = {
  actions: {
    ping: 'actions:ping',
    remoteDesktop: 'actions:remoteDesktop',
    ssh: 'actions:ssh',
    web: 'actions:web',
  },
  app: {
    copyText: 'app:copyText',
    info: 'app:info',
    openAcknowledgements: 'app:openAcknowledgements',
    openLicense: 'app:openLicense',
    openLocalNetworkSettings: 'app:openLocalNetworkSettings',
  },
  credentials: {
    add: 'credentials:add',
    list: 'credentials:list',
    remove: 'credentials:remove',
    rename: 'credentials:rename',
    setTryEverywhere: 'credentials:setTryEverywhere',
  },
  diagnose: {
    cancelTrace: 'diagnose:cancelTrace',
    dhcp: 'diagnose:dhcp',
    dns: 'diagnose:dns',
    dnsLookup: 'diagnose:dnsLookup',
    gateway: 'diagnose:gateway',
    internet: 'diagnose:internet',
    local: 'diagnose:local',
    mtu: 'diagnose:mtu',
    pingOnce: 'diagnose:pingOnce',
    ports: 'diagnose:ports',
    publicAddress: 'diagnose:publicAddress',
    service: 'diagnose:service',
    switchPortEvent: 'diagnose:switchPortEvent',
    switchPortStart: 'diagnose:switchPortStart',
    switchPortStatus: 'diagnose:switchPortStatus',
    switchPortStop: 'diagnose:switchPortStop',
    trace: 'diagnose:trace',
    traceEvent: 'diagnose:traceEvent',
  },
  inventory: {
    clear: 'inventory:clear',
    exportCsv: 'inventory:exportCsv',
    list: 'inventory:list',
    networks: 'inventory:networks',
    remove: 'inventory:remove',
    removeNetwork: 'inventory:removeNetwork',
    removeRun: 'inventory:removeRun',
    renameNetwork: 'inventory:renameNetwork',
    runs: 'inventory:runs',
  },
  map: {
    saveCsv: 'map:saveCsv',
    saveImage: 'map:saveImage',
  },
  menu: {
    command: 'menu:command',
  },
  report: {
    pdf: 'report:pdf',
    show: 'report:show',
  },
  scan: {
    cancel: 'scan:cancel',
    event: 'scan:event',
    localTargets: 'scan:localTargets',
    parseTargets: 'scan:parseTargets',
    start: 'scan:start',
  },
  snmp: {
    choose: 'snmp:choose',
    read: 'snmp:read',
    settings: 'snmp:settings',
    snapshot: 'snmp:snapshot',
    traffic: 'snmp:traffic',
  },
  updates: {
    check: 'updates:check',
    dismissNotice: 'updates:dismissNotice',
    dismissWhatsNew: 'updates:dismissWhatsNew',
    download: 'updates:download',
    install: 'updates:install',
    setMode: 'updates:setMode',
    setUsageCount: 'updates:setUsageCount',
    status: 'updates:status',
  },
  vendors: {
    setAutoCheck: 'vendors:setAutoCheck',
    status: 'vendors:status',
    update: 'vendors:update',
  },
  wifi: {
    authorize: 'wifi:authorize',
    openLocationSettings: 'wifi:openLocationSettings',
    scan: 'wifi:scan',
  },
  zabbix: {
    remove: 'zabbix:remove',
    save: 'zabbix:save',
    snapshot: 'zabbix:snapshot',
    status: 'zabbix:status',
  },
} as const;
