/**
 * 05 절 「Data Sources」 표 — PlaceOS 가 **실제로 쓰는** 데이터 출처(2026-12-19 코드로 확인).
 *
 * 시안의 표는 「대부분 예시 · 연동 준비」였고 출처도 PlaceOS 와 달랐다(주민등록 인구 · 상업용부동산 임대동향 …).
 * 여기는 앱이 읽는 것만 적는다 — 건축물대장(services/building_ledger_live) · 상가정보(store_units) · R-ONE 임대(Page 월세 추정) ·
 * 서울시 생활인구 · 상권분석서비스(footfall_layer · 서울만) · 네이버 검색(Platform 언급) · 토지이음 · V-World(입점 점검 use_check).
 * 출처를 더하거나 빼면 첫 화면의 「데이터 출처」 숫자가 따라 바뀐다(APPLIED_SOURCE_COUNT) — Landing.test 가 그 숫자만 허용한다.
 */
export type SourceStatus = "applied" | "page" | "example";

export const DATA_SOURCES: ReadonlyArray<{ metric: string; source: string; unit: string; status: SourceStatus }> = [
  { metric: "건물·층", source: "국토교통부 건축HUB · 건축물대장", unit: "건물·층", status: "applied" },
  { metric: "점포·업종", source: "소상공인시장진흥공단 · 상가(상권)정보", unit: "점포", status: "applied" },
  { metric: "임대 시세", source: "한국부동산원 R-ONE · 소규모 상가 임대료", unit: "상권 · 추정", status: "applied" },
  { metric: "유동인구", source: "서울시 생활인구 · 상권분석서비스", unit: "상권 · 서울만", status: "applied" },
  { metric: "온라인 언급", source: "네이버 검색 · 블로그·카페·뉴스", unit: "상권", status: "applied" },
  { metric: "입점 점검", source: "토지이음 · V-World 토지이용규제", unit: "필지", status: "applied" },
  { metric: "행정 경계", source: "통계청 센서스용 행정구역경계 (southkorea/seoul-maps, Apache 2.0)", unit: "구", status: "page" },
  { metric: "구별 지표", source: "이 페이지의 예시 데이터 (화면 설명용 합성 수치)", unit: "구", status: "example" },
];

export const SOURCE_STATUS_LABEL: Record<SourceStatus, string> = {
  applied: "적용됨",
  page: "이 페이지 지도",
  example: "예시",
};

/** 첫 화면 「Sources」 칸의 숫자 — 앱에 적용한 출처 수 */
export const APPLIED_SOURCE_COUNT = DATA_SOURCES.filter((row) => row.status === "applied").length;
