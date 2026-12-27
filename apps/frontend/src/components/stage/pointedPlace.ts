/**
 * 목록에서 가리키고 있는 건물 — 오른쪽 화면이 누르기 전에 「어디쯤인지」를 먼저 짚는다(2026-12-27 사용자 요청).
 *
 * Page 의 건물 목록(MapShell)이 적고, 오른쪽 화면(StageView — 지도는 네이버 마커, 3D 는 StageScene)이 읽는다.
 * 두 화면은 App 이 따로 세워 값 하나를 여기 둔다(`usePlanMap` 의 showListed 와 같은 모양). 카메라는 옮기지 않는다.
 */
import { useEffect, useSyncExternalStore } from "react";
import { escapeHTML } from "@/design/components/mapMarkerHtml";
import type { NaverMap } from "@/lib/naverTypes";
import "./pointedPlace.css";

/** `note` 는 이름 아래 한 줄(도로명 · 고른 건물에서 몇 m) */
export interface PointedPlace { id: string; name: string; note: string; lat: number; lng: number }

let pointed: PointedPlace | null = null;
const listeners = new Set<() => void>();
export function pointAt(next: PointedPlace | null): void {
  if (next === pointed) return;
  pointed = next;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const usePointed = () => useSyncExternalStore(subscribe, () => pointed);

/** 이름표를 자리 아래로 내리는 높이(px) — 위쪽에는 단추 · 범례 줄(아래 끝 106px)이 있고, 이름표는 자리에서 72px 위까지 선다 */
export const BELOW_UNDER = 186;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** 자리가 화면(w×h) 밖이면 가장자리 안으로 당긴 자리와 그쪽을 가리키는 각(도). 안에 있거나 화면을 아직 못 쟀으면 null */
export function edgeSpot(x: number, y: number, w: number, h: number): { x: number; y: number; turn: number } | null {
  if (!w || !h || (x >= 0 && x <= w && y >= 0 && y <= h)) return null;
  const px = clamp(x, 24, w - 24), py = clamp(y, BELOW_UNDER, h - 90);
  return { x: px, y: py, turn: Math.round((Math.atan2(y - py, x - px) * 180) / Math.PI) };
}

/** 지도 마커 안의 글 — 건물 이름은 대장에서 온 남의 글이라 감싼다 */
function pinHTML(place: PointedPlace, turn: number | null): string {
  return `<div class="stage-pin${turn == null ? "" : " is-off"}"${turn == null ? "" : ` style="--turn:${turn}deg"`}>`
    + `<span class="stage-pin-tag"><b>${escapeHTML(place.name)}</b>${place.note ? `<span>${escapeHTML(place.note)}</span>` : ""}</span>`
    + `<i class="stage-pin-dot"></i></div>`;
}

/** 지도에 가리킨 자리를 세운다. 화면 밖이면 자리는 그대로 두고 그림만 가장자리로 당긴다(마커의 anchor) */
export function usePointedMarker(map: NaverMap | null, place: PointedPlace | null): void {
  useEffect(() => {
    const maps = window.naver?.maps;
    if (!map || !maps || !place) return;
    const position = new maps.LatLng(place.lat, place.lng);
    const projection = map.getProjection?.(), size = map.getSize?.();
    let shift: { x: number; y: number; turn: number | null } = { x: 0, y: 0, turn: null };
    if (projection && size) {
      const at = projection.fromCoordToOffset(position), mid = projection.fromCoordToOffset(map.getCenter());
      const x = size.width / 2 + at.x - mid.x, y = size.height / 2 + at.y - mid.y;
      const edge = edgeSpot(x, y, size.width, size.height);
      if (edge) shift = { x: x - edge.x, y: y - edge.y, turn: edge.turn };
    }
    const marker = new maps.Marker({
      map, position, zIndex: 1000, clickable: false,
      icon: { content: pinHTML(place, shift.turn), anchor: new maps.Point(shift.x, shift.y) },
    });
    return () => marker.setMap?.(null);
  }, [map, place]);
}
