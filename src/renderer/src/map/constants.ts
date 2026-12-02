/** Timing, colours and thresholds of the map drawing. */

export const TRAFFIC_EVERY_MS = 5000;

/**
 * VLAN colours in a fixed order. They leave out the accent (used for live traffic) and amber (used
 * for PoE) so a coloured cable always means a VLAN; the default VLAN 1 stays neutral grey.
 */
export const VLAN_COLORS = ['#0ea5e9', '#10b981', '#f43f5e', '#d946ef', '#84cc16', '#0d9488'];
export const VLAN_DEFAULT_COLOR = 'var(--text-muted)';
/** Length of each colour's stretch on a trunk cable. */
export const TRUNK_STRIPE = 9;

/** Traffic from which a cable shows moving dots: even a ping (about 1.6 kbps); below it is background chatter. */
export const FLOW_MIN_BPS = 400;

/** How the drawing is fitted to the canvas when a network is opened: never so small that its cards cannot be read. */
export const FIT = { padding: 0.08, minZoom: 0.5, maxZoom: 1, duration: 200 };
/** How the drawing is fitted when the user asks for it: all of it in view, as small as the canvas goes. */
export const FIT_ALL = { ...FIT, minZoom: 0.15 };
