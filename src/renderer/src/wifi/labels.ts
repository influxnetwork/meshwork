/** How the WiFi page words a signal, a generation and a band. */
import type { WifiBand } from '@shared/types';

export function quality(rssi: number): { label: string; tone: 'good' | 'fair' | 'poor' } {
  if (rssi >= -55) return { label: 'Excellent', tone: 'good' };
  if (rssi >= -67) return { label: 'Good', tone: 'good' };
  if (rssi >= -75) return { label: 'Fair', tone: 'fair' };
  return { label: 'Poor', tone: 'poor' };
}

export function generationLabel(gen: number | undefined, band: WifiBand | undefined): string {
  if (!gen) return '—';
  if (gen === 6 && band === '6') return 'Wi-Fi 6E';
  return `Wi-Fi ${gen}`;
}

export function bandLabel(band: WifiBand | undefined): string {
  return band ? `${band} GHz` : '—';
}
