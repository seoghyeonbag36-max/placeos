/**
 * 그림 지도 · 빈 층을 공유 지도(MapHost)에 깔고 걷는 훅, 그리고 「지금 무엇이 깔려 있는가」를 다른 화면에 알리는 자리(2026-12-24).
 *
 * MapShell 은 바탕이 그림 지도일 때 빈 곳이 아닌 건물의 면을 칠하지 않는다 — 흰 건물과 파란 · 빨간 변이 비쳐 보여야 한다.
 * PlatformConsole 은 여기서 실측 범위를 그리는 동안 제 점선을 걷는다 — 같은 선이 두 번 겹치면 어느 쪽도 또렷하지 않다.
 */
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useMapHost } from "@/components/mapHostContext";
import { createPlanLayer, type OnVacant, type PlanLayer, type PlanWhat } from "./planLayer";

const NOTHING = { base: false, vacant: false, coming: false };
let laid = NOTHING;
const listeners = new Set<() => void>();
const setLaid = (next: Partial<typeof laid>) => {
  const was = laid;
  laid = { ...was, ...next };
  if (laid.base !== was.base || laid.vacant !== was.vacant || laid.coming !== was.coming) listeners.forEach((f) => f());
};
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** 바탕이 그림 지도인가 */
export const usePlanShown = (): boolean => useSyncExternalStore(subscribe, () => laid.base);
/** 빈 층과 실측 범위를 여기서 그리는가 — 자료를 받는 중이어도 참이다. 못 받으면 거짓이 된다 */
export const useVacantShown = (): boolean => useSyncExternalStore(subscribe, () => laid.vacant || laid.coming);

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
  const { file, base, marks, pins } = what ?? {};
  useEffect(() => { layer.current?.show(now.current.what); }, [ready, map, wanted, listens, file, base, marks, pins]);
}
