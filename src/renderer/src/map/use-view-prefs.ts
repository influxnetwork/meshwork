/** What the user chose for the map, remembered between sessions: the view options and the side panel. */
import { useCallback, useState } from 'react';
import { DEFAULT_PREFS, DEFAULT_SECTIONS, SECTIONS_KEY, SIDE_KEY, VIEW_KEY, readJson, type ViewPrefs } from './prefs';

/** The view options, how to change some of them, and how to fold or unfold one group. */
export function useViewPrefs() {
  const [prefs, setPrefs] = useState<ViewPrefs>(() => readJson(VIEW_KEY, DEFAULT_PREFS));

  const updatePrefs = useCallback(
    (patch: Partial<ViewPrefs>) =>
      setPrefs((p) => {
        const next = { ...p, ...patch };
        localStorage.setItem(VIEW_KEY, JSON.stringify(next));
        return next;
      }),
    [],
  );

  const toggleGroup = useCallback(
    (id: string) =>
      setPrefs((p) => {
        const next = { ...p, collapsed: p.collapsed.includes(id) ? p.collapsed.filter((c) => c !== id) : [...p.collapsed, id] };
        localStorage.setItem(VIEW_KEY, JSON.stringify(next));
        return next;
      }),
    [],
  );

  return { prefs, updatePrefs, toggleGroup };
}

/** The side panel: whether it is hidden, and which of its sections are open. */
export function useSidePanel() {
  const [sideHidden, setSideHiddenState] = useState(() => localStorage.getItem(SIDE_KEY) === 'hidden');
  const setSideHidden = (hidden: boolean) => {
    setSideHiddenState(hidden);
    localStorage.setItem(SIDE_KEY, hidden ? 'hidden' : 'shown');
  };
  const [sections, setSections] = useState<Record<string, boolean>>(() => readJson(SECTIONS_KEY, DEFAULT_SECTIONS));
  const toggleSection = (id: string) =>
    setSections((s) => {
      const next = { ...s, [id]: !s[id] };
      localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
      return next;
    });
  return { sideHidden, setSideHidden, sections, toggleSection };
}
