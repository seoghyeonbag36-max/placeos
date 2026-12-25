/**
 * 네이버 지도가 다 준비된 때(`init`)를 기다린다(2026-12-25).
 *
 * 레이어와 지도 유형은 이 뒤에만 바꾼다(공식 문서 「레이어」 — 「init 이후 setMap」). 그전에는 SDK 가 타일의 판 번호를 몰라 던지고,
 * 던진 뒤에도 만들다 만 레이어가 지도에 매달려, 다음에 지도를 옮기는 코드까지 던진다 — 화면이 통째로 빈다.
 */
import type { NaverMap, NaverMaps } from "./naverTypes";

const inited = new WeakSet<NaverMap>();
/** `init` 을 듣는다. 듣기를 그만두는 함수를 준다 */
const listen = (map: NaverMap, maps: NaverMaps, run: () => void) => {
  const listener = maps.Event.addListener(map, "init", run);
  return () => maps.Event.removeListener(listener);
};
/** 방금 만든 지도의 `init` 을 적어 둔다 — 만든 자리(MapHost)에서 바로 부르고, 지도를 놓을 때 그만둔다. 지나간 신호는 다시 들을 수 없다 */
export const watchInit = (map: NaverMap, maps: NaverMaps) => listen(map, maps, () => inited.add(map));
/** 지도가 준비된 뒤에 부른다. 이미 됐으면 바로. 듣기를 그만두는 함수를 준다 */
export function onInit(map: NaverMap, maps: NaverMaps, run: () => void): () => void {
  if (!inited.has(map)) return listen(map, maps, run);
  run();
  return () => {};
}
