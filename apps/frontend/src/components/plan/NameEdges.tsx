/**
 * 이름 타일을 다듬는 필터(2026-12-25). 한 번에 두 가지를 한다.
 *
 *   글자 둘레 — 네이버의 이름 타일은 흰 둘레의 반투명한 가장자리 색이 이미 투명도만큼 어두워져 있어, 밝은 바탕에 따로 겹치면 글자마다 회색 테가
 *   낀다. 투명도로 한 번 더 어두워지지 않게 되돌리면 보통 네이버 지도와 같은 흰 둘레가 된다.
 *   아이콘 색 — 가게 아이콘의 진한 색을 가라앉혀(채도 0.6) 빈 층의 연두가 먼저 보이게 한다. 밝기는 그대로라 이름이 읽히는 정도는 같다.
 *   상권 24곳에서 빈 층 말고 진한 색 덩어리가 화면마다 217 → 72개로 준다.
 *
 * 채도는 첫 행렬에 함께 넣는다 — CSS `saturate()` 를 덧대면 타일마다 한 겹을 더 그린다.
 * 거는 자리는 stage.css `[data-names] img` 다. 사파리와 파이어폭스에는 걸지 않는다 — 확인하지 못했다. 그쪽에서는 옅은 회색 테가 남고 색이 네이버 그대로다.
 */
export const NAME_EDGES_ID = "plan-name-edges";
/** 채도 0.6 — CSS `saturate(.6)` 과 같은 행렬이고, 투명도 자리는 모두 불투명하게 채운다 */
const CALM = ".6852 .286 .0288 0 0  .0852 .886 .0288 0 0  .0852 .286 .6288 0 0  0 0 0 0 1";
export const NameEdges = () => (
  <svg className="name-edges" width="0" height="0" aria-hidden="true">
    <filter id={NAME_EDGES_ID} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
      <feColorMatrix in="SourceGraphic" values={CALM} result="color" />
      <feColorMatrix in="SourceGraphic" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1 1" result="clear" />
      <feComposite in="color" in2="clear" operator="arithmetic" k1="0" k2="1" k3="-1" k4="0" />
    </filter>
  </svg>
);
