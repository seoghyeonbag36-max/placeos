/**
 * 흐름 화면의 지도 하나 — 화면이 살아 있는 동안 한 번만 만든다. 상권 고르기(DistrictMap)와 맞춤 상권(MatchMap)이 같이 쓴다.
 * SDK 가 실패하면 `failed` 다. 부르는 화면은 회색 칸으로 물러나고, 목록으로 끝까지 고를 수 있다(가벼운 대안 먼저).
 */
import { useEffect, useRef, useState } from "react";
import { loadNaverMaps } from "@/lib/naverMap";
import type { NaverListener, NaverMap } from "@/lib/naverTypes";

export function useNaverMap() {
  const el = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<NaverMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    let made: NaverMap | null = null;
    let zoomListener: NaverListener | null = null;
    // 인증 실패는 SDK 가 불러진 **뒤에** 올 수 있다(naver.maps 가 null 로 바뀐다 — lib/naverMap) — 그때도 회색 칸으로 물러난다.
    // 로더가 부르는 순간 자기 처리기를 거므로(동기) 그 **뒤에** 잇는다 — 먼저 걸면 로더가 덮어쓴다
    const loading = loadNaverMaps();
    const prevAuthFailure = window.navermap_authFailure;
    const onAuthFailure = () => { prevAuthFailure?.(); if (alive) setFailed(true); };
    window.navermap_authFailure = onAuthFailure;
    loading.then(() => {
      const naver = window.naver;
      if (!alive || !el.current || !naver?.maps) return;
      made = new naver.maps.Map(el.current, {
        center: new naver.maps.LatLng(37.5519, 126.9918), zoom: 11,
        scaleControl: false, mapDataControl: false, zoomControl: true,
      });
      zoomListener = naver.maps.Event.addListener(made, "zoom_changed", () => setZoom(made!.getZoom()));
      setZoom(made.getZoom());
      setMap(made);
    }).catch(() => { if (alive) setFailed(true); });
    return () => {
      alive = false;
      if (window.navermap_authFailure === onAuthFailure) window.navermap_authFailure = prevAuthFailure;
      try {
        if (zoomListener) window.naver?.maps?.Event?.removeListener(zoomListener);
        made?.destroy();
      } catch { /* 인증 실패로 SDK 가 무너진 뒤다 — 걷을 것이 없다 */ }
    };
  }, []);

  return { el, map, failed, zoom };
}
