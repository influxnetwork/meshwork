/**
 * WiFi survey: the current connection, a channel advisor, a channel graph, signal history and
 * every access point in range. Scans repeat every few seconds while the page is open.
 */
import { useEffect, useMemo, useState } from 'react';
import { WifiOff } from 'lucide-react';
import type { WifiBand, WifiReport } from '@shared/types';
import { advise, type Advice } from '@shared/wifi/channels';
import { cleanError, useStore } from './store';
import { EmptyState } from './ui';
import type { SeenNetwork, SignalSample } from './wifi-model';
import { ChartsDock } from './wifi/ChartsDock';
import { ConnectionStrip } from './wifi/ConnectionStrip';
import { NetworkDetail } from './wifi/NetworkDetail';
import { NetworksPanel } from './wifi/NetworksPanel';
import { OptionsDialog } from './wifi/OptionsDialog';
import { LocationNotice, WifiHeader } from './wifi/WifiHeader';
import { useNetworkList } from './wifi/use-network-list';
import { useSurvey } from './wifi/use-survey';
import { useDock, useNotes, useWifiOptions } from './wifi/use-wifi-prefs';

/** Asking the system for Location access, which it requires before naming networks; a scan follows the answer. */
function useLocationAccess(scan: () => Promise<void>) {
  const toast = useStore((s) => s.toast);
  const [asking, setAsking] = useState(false);
  const allowLocation = async () => {
    setAsking(true);
    try {
      const state = await window.api.wifi.authorize();
      if (state === 'authorized') toast('success', 'Location access allowed. Network names appear on the next scan.');
      else if (state === 'denied') toast('error', 'Location access is off for Meshwork Wi-Fi. Turn it on in System Settings.');
      await scan();
    } catch (err) {
      toast('error', cleanError(err));
    } finally {
      setAsking(false);
    }
  };
  return { asking, allowLocation };
}

/** True while the system does not let the app read the names of networks. */
const locationNeeded = (report: WifiReport): boolean => report.location === 'not-determined' || report.location === 'denied' || report.location === 'restricted';

/** How a network with no name is called: hidden when names can be read, else a name the system keeps back. */
const hiddenNameOf = (report?: WifiReport) => (report?.location === 'authorized' || report?.location === 'not-required' ? 'Hidden network' : 'Name hidden');

/** The signal tab follows the selected access point, or the connection when none is selected. `fallback` names the one with no name of its own. */
function signalShown(opened: SeenNetwork | undefined, history: SignalSample[], fallback?: string) {
  if (opened) return { signalPoints: opened.samples, signalTitle: opened.ssid ?? fallback ?? '' };
  return { signalPoints: history, signalTitle: fallback ?? 'Your connection' };
}

/** Shown in place of the page when the first scan fails. */
function Unavailable({ error }: { error: string }) {
  return (
    <div className="page">
      <EmptyState icon={WifiOff} title="Wi-Fi survey is not available">
        {error}
      </EmptyState>
    </div>
  );
}

/** Shown under the heading while Wi-Fi is off. */
function TurnedOff() {
  return (
    <div className="panel">
      <EmptyState icon={WifiOff} title="Wi-Fi is turned off">
        Turn on Wi-Fi to see nearby networks. You do not need to join one.
      </EmptyState>
    </div>
  );
}

/**
 * The connection, the band the charts show (the one asked for, else that of the connection, else
 * 5 GHz), and the advice on channels for that band and for the band of the connection.
 */
function useAdvice(report: WifiReport | undefined, seen: SeenNetwork[], asked: WifiBand | undefined) {
  const own = report?.connection;
  const graphBand: WifiBand = asked ?? own?.channel?.band ?? '5';
  const advice = useMemo(() => (report ? advise(seen, graphBand, own) : undefined), [report, seen, graphBand, own]);
  const ownBand = own?.channel?.band;
  const ownAdvice = useMemo(() => (report && ownBand ? advise(seen, ownBand, own) : undefined), [report, seen, ownBand, own]);
  return { own, graphBand, advice, ownAdvice };
}

export function Wifi() {
  const { options, updateOptions } = useWifiOptions();
  const { report, seen, lastScanAt, now, error, history, scan, paused, setPaused } = useSurvey(options.keepMinutes);
  const { notes, updateNote } = useNotes();
  const list = useNetworkList(seen, notes);
  const { band } = list;
  /** Band drawn in the channel graph and advisor while the list shows all bands; defaults to the connection's. */
  const [chartBand, setChartBand] = useState<WifiBand>();
  const { asking, allowLocation } = useLocationAccess(scan);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [openKey, setOpenKey] = useState<string>();
  const dock = useDock();

  useEffect(() => {
    if (!openKey) return;
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && !optionsOpen && setOpenKey(undefined);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openKey, optionsOpen]);

  const { own, graphBand, advice, ownAdvice } = useAdvice(report, seen, band !== 'all' ? band : chartBand);
  const inRange = seen.filter((n) => n.lastSeen >= lastScanAt).length;
  const hiddenName = hiddenNameOf(report);
  const opened = openKey ? seen.find((n) => n.key === openKey) : undefined;
  const { signalPoints, signalTitle } = signalShown(opened, history, opened ? hiddenName : own?.ssid);
  const openAdvisor = (a: Advice) => {
    if (band === 'all') setChartBand(a.band);
    dock.showDock('advisor');
  };

  if (error && !report) return <Unavailable error={error} />;

  return (
    <>
      <div className="page fit wifi-page">
        <WifiHeader report={report} own={own} inRange={inRange} paused={paused} setPaused={setPaused} list={list} openOptions={() => setOptionsOpen(true)} />

        {report && locationNeeded(report) && <LocationNotice report={report} asking={asking} allowLocation={allowLocation} />}

        {report && !report.poweredOn ? (
          <TurnedOff />
        ) : (
          <>
            <ConnectionStrip own={own} options={options} notes={notes} hiddenName={hiddenName} ownAdvice={ownAdvice} openAdvisor={openAdvisor} />

            <NetworksPanel list={list} total={seen.length} inRange={inRange} scanned={!!report} rows={{ own, options, notes, hiddenName, lastScanAt, now, openKey, setOpenKey }} />

            <ChartsDock
              dock={dock}
              scanned={!!report}
              seen={seen}
              own={own}
              notes={notes}
              hiddenName={hiddenName}
              lastScanAt={lastScanAt}
              band={band}
              graphBand={graphBand}
              counts={list.counts}
              setChartBand={setChartBand}
              advice={advice}
              openKey={openKey}
              setOpenKey={setOpenKey}
              signalPoints={signalPoints}
              signalTitle={signalTitle}
            />
          </>
        )}
      </div>

      {opened && (
        <NetworkDetail
          n={opened}
          own={own}
          options={options}
          note={opened.bssid ? (notes[opened.bssid] ?? '') : ''}
          onNote={(text) => opened.bssid && updateNote(opened.bssid, text)}
          hiddenName={hiddenName}
          now={now}
          onClose={() => setOpenKey(undefined)}
        />
      )}
      <OptionsDialog open={optionsOpen} onOpenChange={setOptionsOpen} options={options} onChange={updateOptions} />
    </>
  );
}
