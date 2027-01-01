import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Database, Download, FileText, Globe, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import type { VendorAutoCheck } from '@shared/types';
import { cleanError, useStore } from './store';
import { relativeTime } from './ui';
import { PrivacySettings, UpdateSettings } from './Updates';
import { ReportSettings } from './ReportDialog';
import { SnmpCredentialSettings } from './settings/SnmpCredentials';
import { LOCALES, useI18n, type TranslationKey } from './i18n';

const AUTO_CHECK: { value: VendorAutoCheck; labelKey: TranslationKey }[] = [
  { value: 'daily', labelKey: 'settings.vendors.daily' },
  { value: 'weekly', labelKey: 'settings.vendors.weekly' },
  { value: 'monthly', labelKey: 'settings.vendors.monthly' },
  { value: 'off', labelKey: 'settings.vendors.off' },
];

const TABS = [
  { id: 'general', labelKey: 'settings.tab.general' as TranslationKey, icon: Globe, body: GeneralSettings },
  { id: 'updates', labelKey: 'settings.tab.updates' as TranslationKey, icon: Download, body: UpdateSettings },
  { id: 'vendors', labelKey: 'settings.tab.vendors' as TranslationKey, icon: Database, body: VendorSettings },
  { id: 'snmp', labelKey: 'settings.tab.snmp' as TranslationKey, icon: KeyRound, body: SnmpCredentialSettings },
  { id: 'report', labelKey: 'settings.tab.report' as TranslationKey, icon: FileText, body: ReportSettings },
  { id: 'privacy', labelKey: 'settings.tab.privacy' as TranslationKey, icon: ShieldCheck, body: PrivacySettings },
] as const;
type TabId = (typeof TABS)[number]['id'];

/** Tab shown when Settings opens again in the same session. */
let lastTab: TabId = 'general';

/**
 * App-wide settings, opened from the app menu (macOS), File menu (Windows) or the title bar. One
 * tab per topic; arrow keys move between tabs.
 */
export function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const refresh = useStore((s) => s.refreshVendors);
  const [tab, setTab] = useState<TabId>(lastTab);
  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);
  const choose = (id: TabId) => {
    lastTab = id;
    setTab(id);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((tItem) => tItem.id === tab);
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = TABS[(i + step + TABS.length) % TABS.length] as (typeof TABS)[number];
    choose(next.id);
    document.getElementById(`settings-tab-${next.id}`)?.focus();
  };
  const Body = (TABS.find((tItem) => tItem.id === tab) ?? TABS[0]).body;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content className="dialog settings">
          <Dialog.Title asChild>
            <h2>{t('settings.title')}</h2>
          </Dialog.Title>
          <Dialog.Description className="muted" style={{ margin: '0 0 14px', fontSize: 12.5 }}>
            {t('settings.subtitle')}
          </Dialog.Description>
          <div className="settings-layout">
            <div className="settings-tabs" role="tablist" aria-orientation="vertical" aria-label={t('settings.sections')} onKeyDown={onKey}>
              {TABS.map((tItem) => (
                <button
                  key={tItem.id}
                  id={`settings-tab-${tItem.id}`}
                  role="tab"
                  aria-selected={tab === tItem.id}
                  aria-controls="settings-panel"
                  tabIndex={tab === tItem.id ? 0 : -1}
                  onClick={() => choose(tItem.id)}
                >
                  <tItem.icon className="icon" /> {t(tItem.labelKey)}
                </button>
              ))}
            </div>
            <div className="settings-panel" id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${tab}`}>
              <Body />
            </div>
          </div>
          <div className="row">
            <Dialog.Close asChild>
              <button className="btn primary">{t('settings.done')}</button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Language selector for the renderer UI. */
function GeneralSettings() {
  const { locale, setLocale, t } = useI18n();
  return (
    <section className="settings-section" aria-labelledby="settings-language">
      <h3 id="settings-language">
        <Globe className="icon muted" /> {t('settings.language.heading')}
      </h3>
      <div className="opt-row">
        <div>
          <b>{t('settings.language.title')}</b>
          <p>{t('settings.language.desc')}</p>
        </div>
        <span className="seg" role="group" aria-label={t('settings.language.title')}>
          {LOCALES.map((l) => (
            <button key={l.id} aria-pressed={locale === l.id} onClick={() => setLocale(l.id)}>
              {l.label}
            </button>
          ))}
        </span>
      </div>
    </section>
  );
}

/** MAC vendor database: what is installed, a manual update and how often the app checks by itself. */
function VendorSettings() {
  const { t } = useI18n();
  const vendors = useStore((s) => s.vendors);
  const refresh = useStore((s) => s.refreshVendors);
  const toast = useStore((s) => s.toast);
  const [busy, setBusy] = useState(false);

  const update = async () => {
    setBusy(true);
    try {
      const res = await window.api.vendors.update();
      toast(res.updated ? 'success' : 'info', res.message);
      await refresh();
      if (res.inventoryChanged) await useStore.getState().load();
    } catch (err) {
      toast('error', cleanError(err));
    } finally {
      setBusy(false);
    }
  };

  const setAutoCheck = async (every: VendorAutoCheck) => {
    try {
      useStore.setState({ vendors: await window.api.vendors.setAutoCheck(every) });
    } catch (err) {
      toast('error', cleanError(err));
    }
  };

  return (
    <section className="settings-section" aria-labelledby="settings-vendors">
      <h3 id="settings-vendors">
        <Database className="icon muted" /> {t('settings.vendors.heading')}
      </h3>
      <div className="opt-row">
        <div>
          <b>{vendors ? t('settings.vendors.prefixes', { count: vendors.prefixes.toLocaleString(), version: vendors.version }) : t('settings.vendors.loading')}</b>
          <p>
            Names device makers in Discover, Network Inventory, WiFi and Map, from the IEEE public lists.
            {vendors && (
              <>
                <br />
                {vendors.source === 'downloaded' && vendors.updatedAt ? `Updated ${relativeTime(vendors.updatedAt)}` : 'Included with the app'}
                {vendors.lastCheckAt ? ` · last checked ${relativeTime(vendors.lastCheckAt)}` : ''}
              </>
            )}
          </p>
        </div>
        <button className="btn sm" disabled={busy} onClick={() => void update()}>
          <RefreshCw className="icon" style={busy ? { animation: 'spin 1.2s linear infinite' } : undefined} />
          {busy ? t('settings.vendors.checking') : t('settings.vendors.checkNow')}
        </button>
      </div>
      <div className="opt-row">
        <div>
          <b>{t('settings.vendors.autoTitle')}</b>
          <p>{t('settings.vendors.autoDesc')}</p>
        </div>
        <span className="seg" role="group" aria-label={t('settings.vendors.autoTitle')}>
          {AUTO_CHECK.map((c) => (
            <button key={c.value} aria-pressed={vendors?.autoCheck === c.value} disabled={!vendors} onClick={() => void setAutoCheck(c.value)}>
              {t(c.labelKey)}
            </button>
          ))}
        </span>
      </div>
    </section>
  );
}
