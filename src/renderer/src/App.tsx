import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Activity, Layers, Moon, Radar, Settings, Sun, Waypoints, Wifi } from 'lucide-react';
import { cleanError, useStore, type View } from './store';
import { Toasts } from './ui';
import { Discover } from './Discover';
import { Inventory } from './Inventory';
import { Wifi as WifiPage } from './Wifi';
import { MapView } from './MapView';
import { SettingsDialog } from './Settings';
import { Diagnose } from './Diagnose';
import { UpdateChip, useUpdateFeed, useUpdates, WelcomeNotice, WhatsNewNotice } from './Updates';
import { t, useI18n, type TranslationKey } from './i18n';
import logoUrl from './assets/logo.png';

// In the order of a site visit: find the devices, keep them, draw them, troubleshoot, then the air.
const MODULES: { id: View; labelKey: TranslationKey; icon: typeof Radar; ready: boolean }[] = [
  { id: 'discover', labelKey: 'nav.discover', icon: Radar, ready: true },
  { id: 'inventory', labelKey: 'nav.inventory', icon: Layers, ready: true },
  { id: 'map', labelKey: 'nav.map', icon: Waypoints, ready: true },
  { id: 'diagnose', labelKey: 'nav.diagnose', icon: Activity, ready: true },
  { id: 'wifi', labelKey: 'nav.wifi', icon: Wifi, ready: true },
];

const TITLE_KEYS: Record<View, TranslationKey> = { map: 'nav.map', discover: 'nav.discover', inventory: 'nav.inventory', diagnose: 'nav.diagnose', wifi: 'nav.wifi' };

export function App() {
  const { locale, t: tr } = useI18n();
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const theme = useStore((s) => s.theme);
  const toggleTheme = useStore((s) => s.toggleTheme);
  const load = useStore((s) => s.load);
  const handleEvent = useStore((s) => s.handleEvent);
  const info = useStore((s) => s.info);
  const scanning = useStore((s) => s.scan.running);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useUpdateFeed();

  useEffect(() => {
    void load();
    return window.api.scan.onEvent(handleEvent);
  }, [load, handleEvent]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(
    () =>
      window.menu.onCommand((command) => {
        const s = useStore.getState();
        if (command === 'view.discover' || command === 'scan.new') s.setView('discover');
        else if (command === 'view.inventory') s.setView('inventory');
        else if (command === 'view.wifi') s.setView('wifi');
        else if (command === 'view.map') s.setView('map');
        else if (command === 'view.diagnose') s.setView('diagnose');
        else if (command === 'theme.toggle') s.toggleTheme();
        else if (command === 'inventory.reload') void s.load();
        else if (command === 'settings.open') setSettingsOpen(true);
        else if (command === 'updates.check') {
          setSettingsOpen(true);
          void window.api.updates.check().then(useUpdates.getState().set, () => undefined);
        }
        else if (command === 'inventory.export') {
          void window.api.inventory.exportCsv().then((path) => path && s.toast('success', t('inv.exportedAllToast', { path })));
        }
      }),
    [],
  );

  return (
    <div className={`app platform-${info?.platform ?? 'darwin'}`}>
      <header className="titlebar">
        <div className="brand">
          <img className="logo" src={logoUrl} alt="" />
          Meshwork
        </div>
        <span className="muted">/</span>
        <span className="crumbs">{tr(TITLE_KEYS[view])}</span>
        <div className="tb-right">
          <UpdateChip />
          {info?.version && (
            <button className="app-version" title={tr('titlebar.about')} aria-label={tr('titlebar.aboutVersion', { version: info.version })} onClick={() => setAboutOpen(true)}>
              v{info.version}
            </button>
          )}
          {scanning && (
            <button className="chip" onClick={() => setView('discover')}>
              <Radar className="icon" style={{ color: 'var(--accent)' }} /> {tr('titlebar.scanning')}
            </button>
          )}
          <button className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label={tr('titlebar.settings')} title={tr('titlebar.settings')}>
            <Settings className="icon" />
          </button>
          <button className="icon-btn" onClick={toggleTheme} aria-label={theme === 'dark' ? tr('titlebar.lightTheme') : tr('titlebar.darkTheme')}>
            {theme === 'dark' ? <Sun className="icon" /> : <Moon className="icon" />}
          </button>
        </div>
      </header>

      <nav className="rail" aria-label={tr('nav.modules')}>
        {MODULES.map((m) => (
          <button
            key={m.id}
            className={view === m.id ? 'active' : ''}
            disabled={!m.ready}
            aria-label={tr(m.labelKey)}
            aria-current={view === m.id ? 'page' : undefined}
            onClick={() => m.ready && setView(m.id)}
          >
            <m.icon className="icon" />
            <span className="tip">{tr(m.labelKey)}</span>
            {m.id === 'discover' && scanning && view !== 'discover' && <span className="badge" />}
          </button>
        ))}
        <div className="spacer" />
      </nav>

      <main className="main">
        {view === 'discover' ? <Discover /> : view === 'wifi' ? <WifiPage /> : view === 'map' ? <MapView /> : view === 'diagnose' ? <Diagnose /> : <Inventory />}
      </main>
      <Toasts />
      <AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} version={info?.version} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
      <WelcomeNotice />
      <WhatsNewNotice />
    </div>
  );
}

/** Version, copyright and the third-party licences; reachable on every platform from the title bar. */
function AboutDialog({ open, onOpenChange, version }: { open: boolean; onOpenChange: (o: boolean) => void; version?: string }) {
  const toast = useStore((s) => s.toast);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content className="dialog about">
          <img className="about-logo" src={logoUrl} alt="" />
          <Dialog.Title asChild>
            <h2>Meshwork</h2>
          </Dialog.Title>
          <Dialog.Description asChild>
            <p className="muted">Version {version ?? '—'}</p>
          </Dialog.Description>
          <p className="about-copy">© {new Date().getFullYear()} Influx Network LLC</p>
          <p className="about-by">
            Free software, GPL-3.0 ·{' '}
            <a href="https://meshwork.influxnetwork.com" target="_blank" rel="noreferrer">
              meshwork.influxnetwork.com
            </a>
          </p>
          <p className="about-note">Meshwork is built with open-source software. Their licences and copyright notices ship with the app.</p>
          <div className="row">
            <button className="btn" onClick={() => void window.api.app.openLicense().catch((err: unknown) => toast('error', cleanError(err)))}>
              Licence
            </button>
            <button
              className="btn"
              onClick={() =>
                void window.api.app.openAcknowledgements().catch((err: unknown) => toast('error', cleanError(err)))
              }
            >
              Third-party licences
            </button>
            <Dialog.Close asChild>
              <button className="btn primary">Close</button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

