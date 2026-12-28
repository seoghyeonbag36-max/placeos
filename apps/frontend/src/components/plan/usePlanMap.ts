/**
 * 우리 그림을 공유 지도(MapHost)에 깔고 걷는 훅, 그리고 「지금 무엇이 깔려 있는가」를 다른 화면에 알리는 자리(2026-12-24).
 *
 * MapShell 은 상가 건물을 여기서 그리는 동안 빈 곳이 아닌 건물의 면을 칠하지 않는다 — 흰 건물이 비쳐 보여야 한다. 네이버의 이름이 그 위에
 * 따로 떠 있으면(`useNamesOver` · 2026-12-25) 빈 건물의 면도 넘긴다(`showListed`) — 다각형은 이름 위에만 그려져 가게 이름을 덮는다.
 * PlatformConsole 은 여기서 실측 범위를 그리는 동안 제 점선을 걷는다 — 같은 선이 두 번 겹치면 어느 쪽도 또렷하지 않다.
 */
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useMapHost } from "@/components/mapHostContext";
import { onInit } from "@/lib/mapInit";
import { createPlanLayer, type OnVacant, type PlanLayer, type PlanWhat } from "./planLayer";
import { splitNames } from "./splitNames";

const NOTHING = { base: false, vacant: false, coming: false, split: false };
let laid = NOTHING;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
const setLaid = (next: Partial<typeof laid>) => {
  const was = laid;
  laid = { ...was, ...next };
  if (laid.base !== was.base || laid.vacant !== was.vacant || laid.coming !== was.coming || laid.split !== was.split) tell();
};
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** 조사한 상가 건물을 여기서 그리는가 */
export const usePlanShown = (): boolean => useSyncExternalStore(subscribe, () => laid.base);
/** 빈 층과 실측 범위를 여기서 그리는가 — 자료를 받는 중이어도 참이다. 못 받으면 거짓이 된다 */
export const useVacantShown = (): boolean => useSyncExternalStore(subscribe, () => laid.vacant || laid.coming);
/** 상가 건물을 여기서 그리고, 네이버의 이름이 그 위에 따로 떠 있는가 */
export const useNamesOver = (): boolean => useSyncExternalStore(subscribe, () => laid.base && laid.split);

/** Page 가 제 검색 · 조건으로 고른 빈 건물 — `ring` 은 [경도, 위도] */
export interface ListedVacant { id: string; ring: readonly (readonly [number, number])[]; sure: boolean }
let listed: readonly ListedVacant[] | null = null;
export function showListed(next: readonly ListedVacant[] | null): void { if (listed !== next) { listed = next; tell(); } }
export const useListed = () => useSyncExternalStore(subscribe, () => listed);

/** 네이버 타일을 바탕과 이름 두 장으로 나눠 둔다. 나눴으면 참 — 지도가 아직 없거나 SDK 가 못 하면 거짓이고 보통 지도가 그대로 남는다 */
export function useSplitNames(wanted: boolean): boolean {
  const { map, ready } = useMapHost();
  useEffect(() => {
    const maps = window.naver?.maps;
    if (!wanted || !ready || !map || !maps) return;
    let undo: (() => void) | undefined;
    const off = onInit(map, maps, () => { undo ??= splitNames(map, maps); if (undo) setLaid({ split: true }); });
    return () => { off(); if (undo) { undo(); setLaid({ split: false }); } };
  }, [wanted, ready, map]);
  return useSyncExternalStore(subscribe, () => laid.split);
}

/**
 * `what` 이 null 이면 네이버 타일을 그대로 둔다. `coming` 은 빈 층 자료를 받는 중 — 그 사이에 다른 화면의 점선과 칩이 번쩍 섰다
 * 사라지지 않게 미리 알린다.
 */
export function usePlanMap(what: PlanWhat | null, onVacant?: OnVacant, coming = false): void {
  const { map, ready } = useMapHost();
  const layer = useRef<PlanLayer | null>(null), now = useRef({ what, onVacant });
  useLayoutEffect(() => { now.current = { what, onVacant }; });
  const wanted = !!what, listens = !!onVacant;
  useEffect(() => {
    if (!coming) return;
    setLaid({ coming: true });
    return () => setLaid({ coming: false });
  }, [coming]);
  useEffect(() => {
    const maps = window.naver?.maps;
    if (!ready || !map || !maps || !wanted) return;
    layer.current = createPlanLayer(map, maps, (base, vacant) => setLaid({ base, vacant }), listens ? (...a) => now.current.onVacant?.(...a) : undefined);
    return () => { layer.current?.dispose(); layer.current = null; };
  }, [ready, map, wanted, listens]);
  const { file, base, marks, range, pins, soft } = what ?? {};
  useEffect(() => { layer.current?.show(now.current.what); }, [ready, map, wanted, listens, file, base, marks, range, pins, soft]);
}
