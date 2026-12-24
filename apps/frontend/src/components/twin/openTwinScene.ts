/**
 * 「3D 트윈으로 보기」 창의 장면 고르기 — 새 엔진(`SceneTwin`) → 종전 장면(`TwinScene`). 둘 다 안 되면 던지고, 창은 2D 층 목록을 보인다.
 *
 * 종전 장면은 버리지 않는다: 상권 그림 자료에 없는 건물(2026-12-24 기준 서울 61,801동 중 388동)과 새 엔진을 못 돌리는 기기가 쓴다.
 * three 는 여기서 import 하지 않는다 — 고른 쪽 코드만 받는다.
 */
import type { BuildingTwin } from "@/lib/api";
import { loadScene, loadVacant, sceneBuilding, sceneDistrict } from "@/lib/sceneGeo";
import { sceneSupport } from "@/lib/sceneSupport";
import type { SceneTwinOptions } from "./SceneTwin";
import type { TwinSceneCallbacks, TwinSceneHandle } from "./TwinScene";

/** `signal` 이 끊기면 null — 받던 것은 버리고 빌린 그림판은 돌려준다 */
export async function openTwinScene(host: HTMLElement, twin: BuildingTwin, district: { id: string; name: string },
  cb: TwinSceneCallbacks, { cover, ...opts }: SceneTwinOptions, signal: AbortSignal): Promise<TwinSceneHandle | null> {
  if (sceneSupport() !== "none") {
    try {
      const [file, units] = await Promise.all([loadScene(district.id), loadVacant(district.id).catch(() => [])]);
      const building = file && sceneBuilding(file, twin);
      if (file && building && !signal.aborted) {
        const { createSceneTwin } = await import("./SceneTwin");
        return await createSceneTwin(host, { twin, building, district: sceneDistrict(file, units, district.name) }, cb, { ...opts, cover }, signal);
      }
    } catch (err) {
      if (!signal.aborted) console.warn("새 3D 를 열지 못해 종전 3D 로 그립니다", err);
    }
    if (signal.aborted) return null;
  }
  const { createTwinScene } = await import("./TwinScene");
  return signal.aborted ? null : createTwinScene(host, twin, cb, opts);
}
