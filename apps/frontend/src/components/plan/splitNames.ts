/**
 * 네이버 지도를 두 장으로 나눠 깐다(2026-12-25 사용자 요청 「섞은 지도에 가게명이나 근처 아파트/시설명이 보이도록」).
 *
 *   아래  이름을 뺀 바탕 — 배경 · 도로 · 건물(`bg.ol`)
 *   위    이름 — 지하철 노선 · 등산로 · 한국어 이름(`sw.ar.lko`). 가게 · 아파트 · 시설 · 역 · 길 이름이 다 여기 있다
 *
 * 둘을 겹치면 보통 네이버 지도와 같은 그림이고, 그 사이에 우리 그림(조사한 상가 · 빈 층)을 끼울 수 있다. 한 장으로 받으면 흰 건물이 이름을 덮는다.
 * 겹 이름은 공식 문서의 「사용자 정의 OverlayType 설정」에 있는 것이다. 지도가 준비된 뒤에만 부른다(lib/mapInit).
 */
import type { NaverLayer, NaverMap, NaverMaps } from "@/lib/naverTypes";

const BARE = "placeos-bare", NAMES = "placeos-names";
export const GROUND_TILES = "bg.ol", NAME_TILES = "sw.ar.lko";

/** 나누고, 되돌리는 함수를 준다. SDK 가 못 하면 아무것도 주지 않고 보통 지도를 그대로 둔다 */
export function splitNames(map: NaverMap, maps: NaverMaps): (() => void) | undefined {
  const { NaverStyleMapTypeOptions: tiles, MapTypeRegistry, Layer } = maps, before = map.getMapTypeId?.();
  if (!tiles?.getNormalMap || !MapTypeRegistry || !Layer || !map.mapTypes || !map.setMapTypeId || !before) return;
  let names: NaverLayer | undefined;
  const undo = () => {
    try { names?.setMap(null); map.setMapTypeId!(before); } catch { /* 인증이 풀려 SDK 가 지도를 걷은 뒤 — 되돌릴 것이 없다 */ }
  };
  try {
    names = new Layer(NAMES, new MapTypeRegistry({ [NAMES]: tiles.getNormalMap({ overlayType: NAME_TILES }) }, NAMES));
    names.setMap(map);
    map.mapTypes.set(BARE, tiles.getNormalMap({ overlayType: GROUND_TILES }));
    map.setMapTypeId(BARE);
  } catch { undo(); return; }     // SDK 가 바뀌어 던지더라도 화면은 서야 한다
  const pane = names.getPaneElement?.();
  if (pane) pane.dataset.names = "";     // 글자 둘레를 다듬는 자리(NameEdges · stage.css)
  return undo;
}
