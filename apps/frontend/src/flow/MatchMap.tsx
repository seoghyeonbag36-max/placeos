/**
 * 맞춤 상권의 지도(2026-12-27) — 목록에 있는 상권이 서울 어디쯤인지 점으로 찍는다.
 * 앞의 몇 곳과 고른 곳은 번호(목록의 순번)와 이름을 달고, 나머지는 작은 점이다. 점을 누르면 목록의 그 줄로 간다.
 *
 * - 순번은 고른 조건과 닮은 순서다. 점의 색 · 크기로 좋고 나쁨을 말하지 않는다.
 * - 구역은 그리지 않는다(위치만 보는 작은 지도다 — 구역은 상권 고르기 지도 `DistrictMap` 이 칠한다).
 * - 지도 SDK 가 실패하면 회색 칸으로 물러난다. 고르는 일은 모두 목록에서 한다.
 * ⛔ 지도 탐색(PPPP 화면 · #/explore)을 대신하지 않는다 — 상권을 고르는 화면의 보조 지도다.
 * → docs/decision-service-report-order-2026-12-26.md 개선 2
 */
import { useEffect, useRef } from "react";
import { escapeHTML } from "@/design/components/mapMarkerHtml";
import type { NaverListener, NaverOverlay } from "@/lib/naverTypes";
import { labelSides, type Side } from "./mapLabels";
import { useNaverMap } from "./useNaverMap";

export interface MatchPlace {
  id: string; name: string;
  /** 상권 중심 — 위도 · 경도 */
  at: [number, number];
  /** 목록의 순번 — 순서를 매기지 않은 목록이면 null */
  no: number | null;
  /** 번호 · 이름을 단다 */
  named: boolean;
  picked: boolean;
}

function markHTML(p: MatchPlace, side: Side | null, hot: boolean): string {
  const text = p.named || p.picked ? p.no ?? (p.picked ? "✓" : "") : "";
  return `<div class="fl-mmap${text ? " is-no" : ""}${p.picked ? " is-on" : ""}${hot ? " is-hot" : ""}"><b>${text}</b>`
    + `${side ? `<span class="is-${side}">${escapeHTML(p.name)}</span>` : ""}</div>`;
}

export function MatchMap({ places, hotId, onSelect }: {
  places: MatchPlace[];
  /** 목록에서 가리킨 상권 — 이름을 띄운다 */
  hotId: string | null;
  onSelect: (id: string) => void;
}) {
  const { el, map, failed } = useNaverMap();
  const drawn = useRef(new Map<string, { marker: NaverOverlay; html: string; click: NaverListener }>());
  const select = useRef(onSelect);
  useEffect(() => { select.current = onSelect; }, [onSelect]);

  // 카메라는 보이는 상권 묶음이 바뀔 때만 맞춘다 — 순서가 바뀌거나 상권을 고를 때 지도가 튀지 않게
  const group = places.map((p) => p.id).sort().join(",");
  useEffect(() => {
    const naver = window.naver;
    if (!map || !naver?.maps || !places.length) return;
    const lat = places.map((p) => p.at[0]), lng = places.map((p) => p.at[1]);
    map.fitBounds(new naver.maps.LatLngBounds(
      new naver.maps.LatLng(Math.min(...lat), Math.min(...lng)), new naver.maps.LatLng(Math.max(...lat), Math.max(...lng)),
    ), { top: 20, right: 20, bottom: 20, left: 20 });
    // group 이 상권 묶음의 정체성이다 — places 배열은 렌더마다 새 객체다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, group]);

  // 그릴 때마다 맞춰 본다 — 달라진 점만 고친다(배율이 바뀌어도 이름표가 겹치지 않게 다시 놓는다)
  useEffect(() => {
    const naver = window.naver;
    if (!map || !naver?.maps) return;
    const at = (p: MatchPlace) => new naver.maps.LatLng(p.at[0], p.at[1]);
    const labeled = places.filter((p) => p.named || p.picked || p.id === hotId);
    const projection = map.getProjection?.();
    const sides = projection
      ? labelSides(labeled.map((p) => { const { x, y } = projection.fromCoordToOffset(at(p)); return { x, y, name: p.name }; }))
      : labeled.map((): Side => "right");
    const marks = drawn.current;
    const gone = new Set(marks.keys());
    for (const p of places) {
      gone.delete(p.id);
      const i = labeled.indexOf(p);
      const hot = p.id === hotId;
      const html = markHTML(p, i < 0 ? null : sides[i], hot);
      const old = marks.get(p.id);
      if (old?.html === html) continue;
      // 앵커를 0 으로 두고 HTML 이 스스로 반만큼 비킨다 — 점 · 번호 원의 한가운데가 상권 중심이다
      const look = { icon: { content: html, anchor: new naver.maps.Point(0, 0) }, zIndex: hot ? 50 : p.picked ? 40 : i < 0 ? 10 : 30 };
      if (old) { old.marker.setOptions(look); old.html = html; continue; }
      const marker = new naver.maps.Marker({ map, position: at(p), clickable: true, ...look });
      marks.set(p.id, { marker, html, click: naver.maps.Event.addListener(marker, "click", () => select.current(p.id)) });
    }
    for (const id of gone) {
      const { marker, click } = marks.get(id)!;
      naver.maps.Event.removeListener(click);
      marker.setMap(null);
      marks.delete(id);
    }
  });

  useEffect(() => {
    const marks = drawn.current;
    return () => {
      try {
        marks.forEach(({ marker, click }) => { window.naver?.maps?.Event?.removeListener(click); marker.setMap(null); });
      } catch { /* 인증 실패로 SDK 가 무너진 뒤다 — 걷을 것이 없다 */ }
      marks.clear();
    };
  }, [map]);

  return (
    <div className="fl-mmap-box" role="region" aria-label="맞춤 상권 지도">
      {failed
        ? <div className="fl-minimap-fallback"><span>지도를 불러오지 못했어요. 목록에서 골라 주세요</span></div>
        : <div ref={el} className="fl-mmap-canvas" aria-hidden="true" />}
    </div>
  );
}
