/**
 * 그림 지도를 공유 지도(MapHost)에 깔고 걷는 훅, 그리고 「지금 바탕이 그림 지도인가」를 다른 화면에 알리는 자리(2026-12-24).
 *
 * MapShell 은 바탕이 그림 지도일 때 빈 곳이 아닌 건물의 면을 칠하지 않는다 — 흰 건물과 파란 · 빨간 변이 비쳐 보여야 한다.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useMapHost } from "@/components/mapHostContext";
import type { SceneFile } from "@/lib/sceneGeo";
import { createPlanLayer, type PlanLayer } from "./planLayer";

let shown = false;
const listeners = new Set<() => void>();
const setShown = (next: boolean) => { shown = next; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const usePlanShown = (): boolean => useSyncExternalStore(subscribe, () => shown);

/** `file` 이 null 이면 네이버 타일을 그대로 둔다 */
export function usePlanMap(file: SceneFile | null): void {
  const { map, ready } = useMapHost();
  const layer = useRef<PlanLayer | null>(null);
  const wanted = !!file;
  useEffect(() => {
    const maps = window.naver?.maps;
    if (!ready || !map || !maps || !wanted) return;
    layer.current = createPlanLayer(map, maps, setShown);
    return () => { layer.current?.dispose(); layer.current = null; };
  }, [ready, map, wanted]);
  useEffect(() => { layer.current?.show(file); }, [ready, map, file]);
}
