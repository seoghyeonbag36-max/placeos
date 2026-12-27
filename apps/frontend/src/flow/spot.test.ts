/** 찾는 자리와 빈 층을 견주는 판정(2026-12-24) — 맞춤 상권 · 빈 자리 목록 · 지도 Page · 자리 상세가 이 판정 하나로 센다. 값은 합성이다. */
import { describe, expect, it } from "vitest";
import type { SpotDistrict } from "@/lib/api";
import { bySpot, countFloors, countSpots, countText, hasSpot, needM2, rentLine, spotChecks, spotText, usageOf, verdictShort, verdictText, type SpotFloor } from "./spot";
import { emptySpot, type SpotAnswers } from "./state";

const PY = 3.3058;
const ask = (over: Partial<SpotAnswers> = {}): SpotAnswers => ({ ...emptySpot(), ...over });
/** 1층 · 대로변 · 승강기 있음 · 15평 · 평당 20만원(월 300만원) */
const at = (over: Partial<SpotFloor> = {}): SpotFloor => ({ floor: 1, bigRoad: true, elevator: true, areaM2: 15 * PY, monthlyRent: 300, rentPerPyeong: 20, ...over });
const statuses = (a: SpotAnswers, f: SpotFloor) => Object.fromEntries(spotChecks(a, f).map((c) => [c.key, c.status]));
const ALL = ask({ floor: "first", road: "big", area: "10_20", rentCap: 300 });

describe("조건마다 견주기", () => {
  it("답한 것만 견준다 — 안 정한 것은 조건이 아니다", () => {
    expect(hasSpot(ask())).toBe(false);
    expect([spotChecks(ask(), at()), spotText(ask())]).toEqual([[], ""]);
    expect(statuses(ask({ road: "inner" }), at())).toEqual({ road: "no" });
    expect(spotText(ask({ floor: "upper", elevator: true, road: "inner", area: "40_up", rentCap: 1000 }))).toBe("2층 이상 · 승강기 필요 · 안쪽 길 · 40평 이상 · 월 1,000만원까지");
  });

  it("모두 맞으면 그렇게, 어긋나면 무엇이 어긋나는지 말한다", () => {
    expect(verdictText(ALL, at())).toBe("내 조건 4개 모두 맞음");
    expect(verdictText(ask({ road: "big" }), at())).toBe("내 조건과 맞음");
    expect(verdictText(ALL, at({ floor: 2, bigRoad: false, monthlyRent: 310 }))).toBe("4개 중 1개 맞음 · 1층 아님 · 대로변 아님 · 월세 상한 넘음");
    expect(verdictText(ask({ floor: "upper", elevator: true }), at({ floor: 3, elevator: false }))).toBe("2개 중 1개 맞음 · 승강기 없음");
    expect(verdictText(ask({ area: "20_40" }), at())).toBe("면적 작음");
    expect([at(), at({ floor: 2 })].map((f) => verdictShort(spotChecks(ALL, f)))).toEqual(["모두 맞음", "4개 중 3개 맞음"]);
  });

  it("자료가 없으면 「안 맞음」이 아니라 「모름」이고, 「모두 맞음」에도 들지 않는다", () => {
    const f = at({ bigRoad: null, elevator: null, monthlyRent: null, rentPerPyeong: null });
    expect(statuses(ask({ floor: "upper", elevator: true, road: "inner", rentCap: 300 }), f)).toEqual({ floor: "no", elevator: "unknown", road: "unknown", rent: "unknown" });
    expect(verdictText(ALL, f)).toBe("4개 중 2개 맞음 · 대로변인지 모름 · 월세 모름");
  });

  it("지하는 「2층 이상」이 아니다", () => {
    expect(statuses(ask({ floor: "upper" }), at({ floor: -1 }))).toEqual({ floor: "no" });
  });
});

describe("필요한 넓이보다 넓은 층", () => {
  const wide = at({ areaM2: 60 * PY, monthlyRent: 1200 });

  it("버리지 않고 「그만큼만 나눠 쓰면 맞음」으로 따로 센다 — 월세도 쓰는 만큼으로 본다", () => {
    expect(usageOf(ALL, wide)).toEqual({ partPy: 20, rent: 400 });
    expect(verdictText(ask({ ...ALL, rentCap: 500 }), wide)).toBe("20평만 나눠 쓰면 맞음");
    expect(verdictShort(spotChecks(ask({ ...ALL, rentCap: 500 }), wide))).toBe("나눠 쓰면 맞음");
    expect(verdictText(ask({ ...ALL, road: "inner", rentCap: 500 }), wide)).toBe("4개 중 3개 맞음(20평만 쓸 때) · 안쪽 길 아님");
  });

  it("「40평 이상」은 더 넓어도 그대로 맞다 — 층 전체가 월세 상한을 넘을 때만 40평으로 나눠 본다", () => {
    expect(statuses(ask({ area: "40_up" }), wide)).toEqual({ area: "yes" });
    expect(statuses(ask({ area: "40_up", rentCap: 1200 }), wide)).toEqual({ area: "yes", rent: "yes" });
    expect(usageOf(ask({ area: "40_up", rentCap: 1000 }), wide)).toEqual({ partPy: 40, rent: 800 });
    expect(statuses(ask({ area: "40_up", rentCap: 1000 }), wide)).toEqual({ area: "part", rent: "yes" });
  });

  it("월세만 답했으면 나누지 않는다 — 얼마나 필요한지 모른다", () => {
    expect(statuses(ask({ rentCap: 500 }), wide)).toEqual({ rent: "no" });
  });

  it("입점 희망서의 두 칸에는 ㎡로 옮기고, 열린 끝은 비운다", () => {
    expect([ask(), ask({ area: "0_10" }), ask({ area: "10_20" }), ask({ area: "40_up" })].map(needM2))
      .toEqual([{ min: null, max: null }, { min: null, max: 33 }, { min: 33, max: 66 }, { min: 132, max: null }]);
  });
});

describe("순서 · 세기", () => {
  it("맞는 조건이 많은 순 → 나누지 않아도 되는 층 먼저 → 월세 낮은 순", () => {
    const a = ask({ ...ALL, rentCap: 500 });
    const floors = { off: at({ floor: 2, monthlyRent: 100 }), part: at({ areaM2: 60 * PY, monthlyRent: 1200 }), dear: at({ monthlyRent: 400 }), cheap: at() };
    expect(Object.entries(floors).sort((x, y) => bySpot(a)(x[1], y[1])).map(([k]) => k)).toEqual(["cheap", "dear", "part", "off"]);
  });

  // 서버 표(`GET /founder/spots`) — ㎡당 월세는 천원. 1층 15평은 월 약 300만원, 60평은 약 1,200만원
  const table: SpotDistrict = {
    rent: [30, 60.5, 27, 22, 20],
    floors: [[1, true, null, true, [15 * PY, 60 * PY]], [1, true, null, false, [16 * PY]], [1, null, null, true, [15 * PY]], [0, true, null, true, [15 * PY]], [2, true, true, true, [15 * PY]]],
  };

  it("표로 세도 층마다 같은 판정이다 — 모르는 것 · 지하 · 2층은 1층 대로변에 들지 않고, 넓은 층은 따로 센다", () => {
    expect(countSpots(ask({ ...ALL, rentCap: 500 }), table)).toEqual({ all: 2, confirmed: 1, part: 1 });
    expect(countSpots(ask({ floor: "upper", elevator: true }), table)).toEqual({ all: 1, confirmed: 1, part: 0 });
    expect(countFloors(ALL, true, [[at(), true], [at(), false], [at({ floor: 2 }), true]])).toEqual({ all: 2, confirmed: 1, part: 0 });
  });

  it("임대료 통계가 없으면 월세를 물은 사람에게는 0곳이 아니라 세지 못했다고 말한다", () => {
    const noRent = { ...table, rent: null };
    expect(countSpots(ALL, noRent)).toBeNull();
    expect(countText(null)).toContain("세지 못했어요");
    expect(countSpots(ask({ floor: "first", road: "big" }), noRent)).toEqual({ all: 3, confirmed: 2, part: 0 });
    expect(rentLine(ALL, noRent)).toBeNull();
  });

  it("수를 말로 옮긴다", () => {
    expect(countText({ all: 1200, confirmed: 900, part: 0 })).toBe("찾는 자리와 맞는 빈 층 1,200곳(확정 900곳)");
    expect(countText({ all: 3, confirmed: 2, part: 9 })).toBe("찾는 자리와 맞는 빈 층 3곳(확정 2곳) · 나눠 쓰면 9곳 더");
    expect(countText({ all: 0, confirmed: 0, part: 9 })).toBe("찾는 자리와 맞는 빈 층은 없고, 나눠 쓰면 9곳");
    expect(countText({ all: 0, confirmed: 0, part: 0 })).toBe("찾는 자리와 맞는 빈 층 없음");
  });

  it("필요한 넓이의 월세는 찾는 층의 값으로 본다 — 2층 이상이면 2층", () => {
    expect(rentLine(ask({ area: "10_20" }), table)).toBe("20평이면 1층 월 약 400만원 추정");
    expect(rentLine(ask({ area: "10_20", rentCap: 300 }), table)).toBe("20평이면 1층 월 약 400만원 추정 · 상한 넘음");
    expect(rentLine(ask({ floor: "upper", area: "10_20", rentCap: 300 }), table)).toBe("20평이면 2층 월 약 178만원 추정 · 상한 안");
    expect(rentLine(ask({ rentCap: 300 }), table)).toBeNull();
  });
});
