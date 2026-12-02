/** The drawer of the map: which device has its details open. */
import { useEffect, useState } from 'react';
import type { MapNode } from '../map-model';

/**
 * The device whose details are open: one of the inventory (`openId`), or one on the map that is
 * not in the inventory (`openNodeId`), shown in its own drawer. Escape closes it, and so does its
 * device leaving the map (a rescan, another network).
 */
export function useDrawer(byId: Map<string, MapNode>) {
  const [openId, setOpenId] = useState<string>();
  const [openNodeId, setOpenNodeId] = useState<string>();
  const closeDrawer = () => {
    setOpenId(undefined);
    setOpenNodeId(undefined);
  };
  /** Opens the details of an inventory device. */
  const openAsset = (id: string) => {
    setOpenNodeId(undefined);
    setOpenId(id);
  };
  /** Opens the details of a device that is not in the inventory. */
  const openNode = (id: string) => {
    setOpenId(undefined);
    setOpenNodeId(id);
  };

  useEffect(() => {
    if (openNodeId && !byId.has(openNodeId)) setOpenNodeId(undefined);
  }, [openNodeId, byId]);

  useEffect(() => {
    if (!openId && !openNodeId) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpenId(undefined);
      setOpenNodeId(undefined);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openId, openNodeId]);

  return { openId, openNodeId, closeDrawer, openAsset, openNode };
}
