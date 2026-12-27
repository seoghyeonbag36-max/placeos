import { SITE_SCOPE_KEY } from "@/lib/siteScope";

/** Page의 탐색 조건과 후보는 앱 메모리에서만 유지한다. 서버 자료를 별도로 저장하지 않는다. */
export type VacancyFilter = "all" | "full" | "partial" | "high" | "empty" | "confirmed" | "probable" | "unknown";

export interface PageWorkspace {
  districtId: string;
  query: string;
  status: VacancyFilter;
  selectedId: string | null;
  savedIds: Record<string, string[]>;
  notes: Record<string, string>;
  /** Platform 「이 상권 공실 3D로 보기」 — Page 가 열리면 트윈을 띄우고 지운다 */
  openTwin?: boolean;
}

export const createPageWorkspace = (): PageWorkspace => ({
  districtId: SITE_SCOPE_KEY === "gwangju" ? "gj-chungjang" : "garosugil", query: "", status: "all", selectedId: null,
  savedIds: {}, notes: {},
});

/** 고른 층 — Page 의 「빈 층 임대료」 표 · 오른쪽 3D · Proposal 이 같은 층을 본다(2026-12-24). 지하는 음수 */
export interface FloorPick { buildingId: string; lv: number }

/** 흐름에서 고른 자리(층 매물 id `vfu-{지번}-{층}`)의 층 — 그 지번의 건물을 보고 있을 때만(건물 id 는 지번으로 시작한다) */
export function floorOfSpace(spaceId: string | null, buildingId: string | null): FloorPick | null {
  const m = spaceId ? /^vfu-([^-]+)-(-?\d+)$/.exec(spaceId) : null;
  return m && buildingId?.split("-")[0] === m[1] ? { buildingId, lv: Number(m[2]) } : null;
}

/** 건물 식별자만 인계한다. 층 표본·클라이언트 수치를 시뮬레이션 입력으로 바꾸지 않는다. */
export interface BuildingSelection {
  districtId: string;
  buildingId: string;
  buildingName: string;
  /** 3D 트윈에서 층을 골라 넘겼으면 층 매물 id(`vfu-`) */
  unitId?: string;
}

/**
 * Posting → Program 인계(화면설계서 2판 인계 표).
 *
 * Program 은 이 값으로 거점·업종·주소를 채우고 그 공실을 **검증할 자리**(`unit_id`)로 싣는다.
 * 「검증할 자리」 안내·지도 핀도 띄운다. 아이템·가설은 창업자가 넣는다 — 여기 없는 값을 지어
 * 채우지 않는다. 임대료는 안내 문구에만 쓴다(Posting 추정값이라 창업자의 예산 구간과 섞지 않는다).
 * 전략명은 브리프의 `tier` 로 간다.
 */
export interface ProgramHandoff {
  buildingId?: string;
  districtId: string;
  districtName?: string;
  unitId: string;
  unitName: string;
  address?: string | null;
  inputsSource?: Record<string, string> | null;
  lat: number;
  lng: number;
  /** 평 */
  area: number;
  floor: string;
  /** 만원/월 — Posting 자리의 R-ONE 추정 임대료 */
  rent: number;
  /** 계산에 쓴 업종, 없으면 건물 대표 업종. 둘 다 없으면 null(카테고리를 비운다) */
  industry: string | null;
  /** 회수되는 전략 중 추천(없으면 가장 빠른 것)의 이름. 계산 전·전부 회수 불가면 null */
  strategy: string | null;
  /** 생성 시점에 확인한 비용 결과. 숫자는 재계산하거나 매출 실측처럼 해석하지 않는다. */
  calculation?: { input: unknown; result: import("./api").SimulateResult };
}
