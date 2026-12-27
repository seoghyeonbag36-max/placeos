import { useEffect, useState } from "react";
import { getVisits, type VisitFloors } from "@/lib/api";

/**
 * 그 건물에 붙은 방문자 확인(2026-12-27) — `buildingId` 가 있을 때만 받는다(Page 2단계).
 * 못 받았거나 표(DB 마이그레이션)가 아직 없으면 `floors` 가 null 이고, 화면은 묻지도 보이지도 않는다.
 */
export function useVisits(buildingId: string | null) {
  const [got, setGot] = useState<{ id: string; floors: VisitFloors } | null>(null);
  useEffect(() => {
    if (!buildingId) return;
    let stale = false;
    getVisits(buildingId).then((v) => { if (!stale) setGot(v.ready ? { id: buildingId, floors: v.floors } : null); }, () => undefined);
    return () => { stale = true; };
  }, [buildingId]);
  return {
    floors: got && got.id === buildingId ? got.floors : null,
    /** 누른 뒤 서버가 돌려준 새 합계 */
    put: (floors: VisitFloors) => { if (buildingId) setGot({ id: buildingId, floors }); },
  };
}
