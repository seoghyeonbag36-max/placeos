/**
 * 사용자가 올린 도면(층마다 하나) — 이 브라우저 안 object URL 로만 읽고 서버로 보내지 않는다.
 * 대화상자가 한 번 만들어 오른쪽 패널(`FloorPlan`)과 가운데 「평면 2D」(`FloorPlanViewer`)에 같이 넘긴다 —
 * 어느 쪽에서 올려도 두 곳에 같은 도면. 닫으면 URL 을 놓는다.
 * (컴포넌트 파일과 나눠 둔다 — 빠른 새로고침(react-refresh)은 컴포넌트만 내보내는 파일에서 돈다)
 */
import { useEffect, useMemo, useRef, useState } from "react";

export interface PlanOverlay { url: string; name: string; opacity: number; rotate: number; scale: number }
export interface PlanOverlays {
  get(lv: number): PlanOverlay | undefined;
  load(lv: number, file: File | undefined): void;
  patch(lv: number, next: Partial<PlanOverlay>): void;
  clear(lv: number): void;
}

export function usePlanOverlays(): PlanOverlays {
  const [map, setMap] = useState<Record<number, PlanOverlay>>({});
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const live = urls.current;
    return () => { live.forEach((u) => URL.revokeObjectURL(u)); live.clear(); };
  }, []);
  return useMemo<PlanOverlays>(() => {
    const drop = (lv: number) => {
      const old = map[lv];
      if (old) { URL.revokeObjectURL(old.url); urls.current.delete(old.url); }
    };
    return {
      get: (lv) => map[lv],
      load: (lv, file) => {
        if (!file || !file.type.startsWith("image/")) return;
        const url = URL.createObjectURL(file);
        urls.current.add(url);
        drop(lv);
        setMap((o) => ({ ...o, [lv]: { url, name: file.name, opacity: 0.6, rotate: 0, scale: 1 } }));
      },
      patch: (lv, next) => setMap((o) => (o[lv] ? { ...o, [lv]: { ...o[lv], ...next } } : o)),
      clear: (lv) => { drop(lv); setMap((o) => { const n = { ...o }; delete n[lv]; return n; }); },
    };
  }, [map]);
}
