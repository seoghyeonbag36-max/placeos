/**
 * Proposal 의 지도에서 희망서를 쓰는 자리를 짚는다(2026-12-25 사용자 요청 「Proposal에도 Platform, Page와 같은 지도 형식」).
 *
 * 바탕 · 이름 · 빈 층은 Platform 과 같은 지도다(StageView · planLayer). 여기서는 고른 건물의 굵은 테두리와 이름표, 그 자리로 다가가는 카메라,
 * 확대 단추만 더한다. 지도는 세 화면이 하나를 같이 쓰므로(MapHost) 떠날 때 보던 자리로 돌려놓는다 — Page 로 돌아가면 배율이 그대로여야 한다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMapHost } from "@/components/mapHostContext";
import { floorText } from "@/components/stage/stageText";
import { centerInView, fitInView } from "@/components/useMapMarkers";
import { escapeHTML } from "@/design/components/mapMarkerHtml";
import { colors } from "@/design/tokens/colors";
import type { BuildingTwin } from "@/lib/api";
import { dec, firstFloor, sceneBuilding, toLatLng, type SceneFile } from "@/lib/sceneGeo";
import { M_PER_LAT } from "@/lib/twinGeometry";
import { PLAN_MIN_ZOOM } from "./planLayer";

/** 고른 건물 둘레 — 건물이 한 채씩 보이고 가게 이름이 거의 다 뜨는 배율. 그때 1m 가 몇 px 인가 */
const CLOSE_UP = 18, CLOSE_PX = 2.1;
/** 건물 북쪽에 서는 이름표의 높이(px · stage.css `.sl-building`) */
const TAG_H = 66;
/** Page 에서 고른 건물(MapShell)과 같은 테두리. 속은 비운다 — 다각형은 네이버의 이름 위에만 그려져 가게 이름을 덮는다 */
const OUTLINE = { strokeColor: colors.action.base, strokeWeight: 4, strokeOpacity: 1, fillOpacity: 0, clickable: false, zIndex: 200 };
/** 건물 모양 자료가 없거나(1㎡ 도 안 되는 외곽선이 온다) `TINY_M` 보다 작으면 테두리가 점으로 뭉친다 — 이만한(m) 동그라미를 두른다 */
const SPOT_M = 9, TINY_M = 5;

type LatLng = readonly [lat: number, lng: number];
const span = (points: readonly LatLng[], i: 0 | 1): [number, number] => { const v = points.map((p) => p[i]); return [Math.min(...v), Math.max(...v)]; };

/** `twin` 이 없으면 상권 전체를 보인다. `waiting` 은 건물 자료를 받는 중 — 그동안은 카메라를 두고, `shown` 은 지금 지도를 보는가(3D 가 덮으면 거짓) */
export function PickedPlace({ file, twin, name, floor, shown, waiting }: {
  file: SceneFile | null; twin: BuildingTwin | null; name?: string; floor: number | null; shown: boolean; waiting: boolean;
}) {
  const { map, ready } = useMapHost();
  // 3D 로만 보는 동안에는 지도를 건드리지 않는다. 한 번 본 뒤로는 3D 를 오가도 사람이 옮겨 둔 카메라를 지킨다
  const [on, setOn] = useState(shown);
  if (shown && !on) setOn(true);
  const live = on && ready ? map : null;

  const place = useMemo(() => {
    if (!twin) return null;
    // 지도에 칠한 빈 건물과 같은 외곽선 — 자료가 다르면 테두리가 면과 어긋난다. 그림 자료에 없는 건물만 제 자료의 외곽선을 쓴다
    const k = file ? sceneBuilding(file, twin)?.k ?? -1 : -1;
    const ring: readonly LatLng[] = file && k >= 0 ? dec(file.B[k][0]).map(([x, y]) => toLatLng(file.o, x, y)) : twin.ring;
    const [s, n] = span(ring, 0), [w, e] = span(ring, 1), lat = (s + n) / 2, size = Math.max(n - s, (e - w) * Math.cos((lat * Math.PI) / 180)) * M_PER_LAT;
    if (!(size >= TINY_M)) return { ring: null, lat: twin.lat, lng: twin.lng, top: twin.lat + SPOT_M / M_PER_LAT, size: 2 * SPOT_M };
    return { ring, lat, lng: (w + e) / 2, top: n, size };
  }, [file, twin]);
  const level = twin ? twin.floors.find((f) => f.lv === floor) ?? firstFloor(twin.floors) : null;
  const guess = level?.status === "vacant_probable", vacant = guess || level?.status === "vacant_confirmed";
  const title = name ?? twin?.name ?? "고른 건물", line = level ? floorText(level.lv, level.status) : "";

  const home = () => {
    const naver = window.naver;
    if (!live || !naver?.maps) return;
    if (place) {
      // 시장 · 백화점처럼 큰 건물은 테두리가 화면을 넘친다 — 화면의 6할에 들 때까지 물러난다
      const view = live.getSize?.(), room = view ? Math.min(view.width, view.height) * 0.6 : Infinity;
      let zoom = CLOSE_UP;
      while (zoom > PLAN_MIN_ZOOM + 1 && place.size * CLOSE_PX * 2 ** (zoom - CLOSE_UP) > room) zoom -= 1;
      live.setZoom(zoom);
      centerInView(live, naver, place.lat, place.lng, TAG_H);
      return;
    }
    if (!file) return;
    const range = file.H.flatMap((h) => dec(h).map(([x, y]) => toLatLng(file.o, x, y))), [s, n] = span(range, 0), [w, e] = span(range, 1);
    fitInView(live, naver, new naver.maps.LatLngBounds(new naver.maps.LatLng(s, w), new naver.maps.LatLng(n, e)), undefined, PLAN_MIN_ZOOM);
  };
  const go = useRef(home);
  useLayoutEffect(() => { go.current = home; });

  useEffect(() => {
    if (!live) return;
    const center = live.getCenter(), zoom = live.getZoom();
    return () => {
      if (live.getElement?.().isConnected === false) return;     // 상권을 바꾸면 지도째 걷힌다 — 되돌릴 화면이 없다
      live.setZoom(zoom);
      live.setCenter(center);
    };
  }, [live]);
  // 건물이 바뀔 때만 다가간다 — 층만 바뀌면 보던 자리에서 이름표만 바뀐다
  const target = twin ? twin.id : waiting || !file ? null : file.id;
  useEffect(() => { if (live && target !== null) go.current(); }, [live, target]);

  useEffect(() => {
    const maps = window.naver?.maps;
    if (!live || !maps || !place) return;
    const at = (lat: number, lng: number) => new maps.LatLng(lat, lng), line4 = { ...OUTLINE, map: live, strokeStyle: guess ? "shortdash" : "solid" };
    const edge = place.ring ? new maps.Polygon({ ...line4, paths: place.ring.map(([lat, lng]) => at(lat, lng)) })
      : new maps.Circle({ ...line4, center: at(place.lat, place.lng), radius: SPOT_M });
    const tag = new maps.Marker({
      map: live, position: at(place.top, place.lng), clickable: false, zIndex: 300,
      icon: { content: `<div class="picked-tag sl-building${vacant ? " is-vacant" : ""}"><b>${escapeHTML(title)}</b>${line && `<span>${escapeHTML(line)}</span>`}</div>`, anchor: new maps.Point(0, 0) },
    });
    return () => { edge.setMap(null); tag.setMap(null); };
  }, [live, place, guess, vacant, title, line]);

  if (!shown || !live) return null;
  const zoom = (by: number) => live.setZoom(live.getZoom() + by);
  return (
    <div className="stage-nav" role="group" aria-label="지도 확대">
      <button type="button" aria-label="확대" onClick={() => zoom(1)}>+</button>
      <button type="button" aria-label="축소" onClick={() => zoom(-1)}>−</button>
      <button type="button" className="is-home" onClick={home}>처음</button>
    </div>
  );
}
