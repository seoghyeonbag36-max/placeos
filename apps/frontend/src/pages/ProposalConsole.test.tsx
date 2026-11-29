/**
 * Proposal 화면(2026-11-29) — 「입점 희망서 작성」이 채울 값을 PlaceOS 에 입력된 정보로 만든다:
 * 흐름 답(창업자가 적은 것) · 고른 자리 · 그 건물의 소유자 확인 매물(같은 층만) · Plan 메뉴 설정 요약. 다른 건물의 흐름 자리는 섞지 않는다.
 * 아래 건물 · 주소 · 금액은 테스트 전용 합성값이다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as api from "@/lib/api";
import type { DirectListingCard } from "@/lib/api";
import { clearFlow, FLOW_KEY } from "@/flow/state";
import { clearPlanSummary, savePlanSummary } from "@/lib/planSummary";
import { floorFromUnitId, floorNumberOf, splitSpaceLabel } from "@/lib/proposalPlace";
import ProposalConsole from "./ProposalConsole";

const listing = (over: Partial<DirectListingCard>): DirectListingCard => ({
  id: "L1", title: "합성빌딩 매물", district_id: "garosugil", building_id: "B1", address: "서울 강남구 합성로 1", lat: 37.52, lng: 127.02,
  floor: 2, unit_label: "201호", area_m2: 66.12, use_type: "근린생활시설", ledger_use: "제2종근린생활시설", deal_type: "lease", deal_label: "임대",
  deposit_manwon: 5000, monthly_rent_manwon: 280, maintenance_manwon: 15, rent_free_months: 0, min_term_months: null, available_from: null,
  vacant_since: null, popup_min_days: null, popup_max_days: null, popup_daily_manwon: null, preferred_industries: [], excluded_industries: [],
  description: "", poster_relation: "owner", poster_label: "건물주", facilities: { exhaust_ok: true, power_kw: null, water_ok: true },
  verified: true, is_ad: false, flags: {} as DirectListingCard["flags"], published_at: null, ...over,
});

const flow = (over: Record<string, unknown> = {}) => window.localStorage.setItem(FLOW_KEY, JSON.stringify({
  v: 1, goal: "start", industryKey: "cafe", districtId: "garosugil", rentCap: 300, rentCapAnswered: true,
  spaceId: "vfu-B1-2", spaceLabel: "합성빌딩 2층", spaceAt: { buildingId: "B1", name: "합성빌딩", lat: 37.52, lng: 127.02 },
  costs: { deposit: 3000 }, ...over,
}));

const input = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;
const fill = () => fireEvent.click(screen.getByRole("button", { name: "입점 희망서 작성 — PlaceOS 에 입력한 정보로 채우기" }));

afterEach(() => { cleanup(); clearFlow(); clearPlanSummary(); window.sessionStorage.clear(); });

describe("자리 이름 읽기", () => {
  it("층 매물 id 의 층 · 흐름 자리 이름의 건물 · 층", () => {
    expect(floorFromUnitId("vfu-1144010400102030004-2")).toBe("2");
    expect(floorFromUnitId("vfu-B1-12")).toBe("12");
    expect(floorFromUnitId("vfu-B1-B1")).toBe("지하 1");
    expect(floorFromUnitId("vfu-B1--2")).toBe("지하 2");
    expect(floorFromUnitId("vu-g1")).toBe("");
    expect(floorFromUnitId(null)).toBe("");
    expect(splitSpaceLabel("성수빌딩 1층")).toEqual({ building: "성수빌딩", floor: "1" });
    expect(splitSpaceLabel("○○빌딩 지하 1층")).toEqual({ building: "○○빌딩", floor: "지하 1" });
    expect(splitSpaceLabel("이름만")).toEqual({ building: "이름만", floor: "" });
    expect(splitSpaceLabel(null)).toEqual({ building: "", floor: "" });
    expect(floorNumberOf("2")).toBe(2);
    expect(floorNumberOf("지하 1")).toBe(-1);
    expect(floorNumberOf("옥탑")).toBeNull();
  });
});

describe("Proposal — 입점 희망서 작성이 채우는 값", () => {
  it("흐름 답 · 같은 층 건물주 확인 매물 · Plan 요약으로 채우고, 매물 금액은 내 희망 금액에 넣지 않는다", async () => {
    flow();
    savePlanSummary({ ownership: "franchise", menuNames: ["아메리카노", "라떼"], openDays: 26, hoursPerDay: 10, avgPrice: 5200, costRate: 0.31,
      fixedMonthly: 620, equipment: [], requiredDaily: 87, industryFoodRate: null, place: null });
    const listings = vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 2, notice: "", items: [
      listing({ id: "L3", floor: 3, unit_label: "301호" }),
      listing({ id: "L2", floor: 2, unit_label: "201호" }),
    ] });
    const me = vi.spyOn(api, "getMe");
    render(<ProposalConsole guided districtId="garosugil" industryLabel="카페·디저트" />);
    await waitFor(() => expect(listings).toHaveBeenCalledWith({ building_id: "B1" }));
    await screen.findByText(/이 매물\(건물주가 적은 값\)/);
    fill();
    expect(input("건물·주소").value).toBe("합성빌딩 · 서울 강남구 합성로 1");
    expect(input("층").value).toBe("2");
    expect(input("호실").value).toBe("201");
    expect(input("전용 면적").value).toBe("66.1");
    expect(input("보증금(만 원)").value).toBe("3000");      // 흐름 답 — 매물의 5,000 이 아니다
    expect(input("월세(만 원)").value).toBe("300");         // 흐름의 월세 상한 — 매물의 280 이 아니다
    expect(input("관리비(만 원)").value).toBe("15");        // 흐름 답이 없어 건물주가 적은 관리비
    expect(input("업종").value).toBe("카페·디저트");
    expect(input("주로 파는 것").value).toBe("아메리카노 · 라떼");
    expect((screen.getByRole("radio", { name: "가맹점" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: "예비 창업자" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("region", { name: "자동으로 넣지 않는 값" }).textContent).toContain("87개");
    expect(me).not.toHaveBeenCalled();                     // 로그인 전에는 계정을 부르지 않는다
  });

  it("Page 에서 다른 건물을 골랐으면 흐름의 자리(이름 · 층)를 섞지 않는다", async () => {
    flow();
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    render(<ProposalConsole guided districtId="garosugil" selection={{ districtId: "garosugil", buildingId: "B9", buildingName: "다른빌딩", unitId: "vfu-B9-4", requestId: 1 }} />);
    await waitFor(() => expect(api.listDirectListings).toHaveBeenCalledWith({ building_id: "B9" }));
    fill();
    expect(input("건물·주소").value).toBe("다른빌딩");
    expect(input("층").value).toBe("4");
    // 이름을 모르는 선택(「고른 건물」)이면 흐름의 다른 건물 이름을 쓰지 않고 비워 둔다
    cleanup();
    render(<ProposalConsole guided districtId="garosugil" selection={{ districtId: "garosugil", buildingId: "B9", buildingName: "고른 건물", requestId: 0 }} />);
    fill();
    expect(input("건물·주소").value).toBe("");
    expect(input("층").value).toBe("");
  });

  it("같은 건물이라도 고른 층의 매물이 없으면 다른 층 매물로 채우지 않는다", async () => {
    flow({ spaceId: "vfu-B1-5", spaceLabel: "합성빌딩 5층" });
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 1, notice: "", items: [listing({ floor: 2 })] });
    render(<ProposalConsole guided districtId="garosugil" />);
    await waitFor(() => expect(api.listDirectListings).toHaveBeenCalled());
    fill();
    expect(input("층").value).toBe("5");
    expect(input("호실").value).toBe("");
    expect(input("건물·주소").value).toBe("합성빌딩");
  });

  it("「매칭 · 계약 현황」 쪽이 있고, 거기서 「입점 희망서 작성」으로 돌아간다", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    render(<ProposalConsole guided districtId="garosugil" />);
    const nav = screen.getByRole("navigation", { name: "입점 희망" });
    expect([...nav.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["입점 희망서 작성", "매칭 · 계약 현황"]);
    fireEvent.click(screen.getByRole("button", { name: "매칭 · 계약 현황" }));
    expect(screen.getByRole("list", { name: "Proposal 흐름" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "입점 희망서 작성으로 →" }));
    expect(screen.getByRole("button", { name: "입점 희망서 작성" }).getAttribute("aria-current")).toBe("page");
  });
});
