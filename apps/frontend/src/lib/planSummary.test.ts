/** Plan(메뉴 설정) 요약 — Proposal 「입점 희망서 작성」이 읽는 다리(2026-11-29). 이 탭에만 두고 깨진 칸은 비운다. */
import { afterEach, describe, expect, it } from "vitest";
import { clearPlanSummary, loadPlanSummary, PLAN_SUMMARY_KEY, savePlanSummary } from "./planSummary";

const base = {
  ownership: "franchise" as const, menuNames: ["아메리카노", "라떼"], openDays: 26, hoursPerDay: 10,
  avgPrice: 5200, costRate: 0.31, fixedMonthly: 620, equipment: ["에스프레소 머신"], requiredDaily: 87, industryFoodRate: 35.2, place: "합성빌딩 1F",
};

afterEach(() => { clearPlanSummary(); window.sessionStorage.clear(); });

describe("Plan 요약", () => {
  it("저장한 값을 그대로 읽고, 이 탭의 sessionStorage 에만 둔다(localStorage 에는 없다)", () => {
    expect(loadPlanSummary()).toBeNull();
    savePlanSummary(base);
    const got = loadPlanSummary()!;
    expect(got).toMatchObject({ v: 1, ...base });
    expect(got.updatedAt).toBeGreaterThan(0);
    expect(window.sessionStorage.getItem(PLAN_SUMMARY_KEY)).toContain("아메리카노");
    expect(window.localStorage.getItem(PLAN_SUMMARY_KEY)).toBeNull();
  });

  it("모양이 깨진 칸만 비운다 — 한 칸 때문에 전부 잃지 않는다", () => {
    window.sessionStorage.setItem(PLAN_SUMMARY_KEY, JSON.stringify({
      v: 1, ownership: "??", menuNames: ["  김밥 ", 3, ""], openDays: -1, hoursPerDay: "10", avgPrice: 4000, costRate: 1.4,
      fixedMonthly: null, equipment: "오븐", requiredDaily: 50, industryFoodRate: 33, place: 7, updatedAt: 1,
    }));
    expect(loadPlanSummary()).toEqual({
      v: 1, ownership: "independent", menuNames: ["김밥"], openDays: null, hoursPerDay: null, avgPrice: 4000, costRate: null,
      fixedMonthly: null, equipment: [], requiredDaily: 50, industryFoodRate: 33, place: null, updatedAt: 1,
    });
  });

  it("다른 판(v)이나 JSON 이 아니면 읽지 않는다 · 지우면 없다", () => {
    window.sessionStorage.setItem(PLAN_SUMMARY_KEY, JSON.stringify({ ...base, v: 2 }));
    expect(loadPlanSummary()).toBeNull();
    window.sessionStorage.setItem(PLAN_SUMMARY_KEY, "{not json");
    expect(loadPlanSummary()).toBeNull();
    savePlanSummary(base);
    clearPlanSummary();
    expect(loadPlanSummary()).toBeNull();
  });
});
