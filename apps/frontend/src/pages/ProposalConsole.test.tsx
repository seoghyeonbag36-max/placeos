/**
 * Proposal 화면(2026-11-29) — 열면 채워 둘 값을 PlaceOS 에 입력된 정보로 만든다(2026-12-26 부터 누르지 않아도 채운다 · 금액은 누를 때만):
 * 흐름 답(창업자가 적은 것) · 고른 자리 · 그 건물의 소유자 확인 매물(같은 층만) · Plan 메뉴 설정 요약. 다른 건물의 흐름 자리는 섞지 않는다.
 * 아래 건물 · 주소 · 금액은 테스트 전용 합성값이다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as api from "@/lib/api";
import type { BuildingTwin, DirectListingCard, UseCheckList } from "@/lib/api";
import { clearFlow, FLOW_KEY } from "@/flow/state";
import { clearPlanSummary, savePlanSummary } from "@/lib/planSummary";
import { floorFromUnitId, floorNumberOf, splitSpaceLabel } from "@/lib/proposalPlace";
import { makeBriefPdf } from "@/lib/briefPdf";
import { goToStep, stepTitle } from "@/test/planSteps";
import ProposalConsole from "./ProposalConsole";

// PDF 그리기(캔버스)는 jsdom 에 없다 — 만들기만 가짜로 바꾼다(양식 모델 · 파일 이름은 진짜)
vi.mock("@/lib/briefPdf", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/briefPdf")>()), makeBriefPdf: vi.fn() }));

// Proposal 은 **지도 없이 한 페이지에 한 질문**씩 넘어간다(2026-11-30 · 화면설계서 6판 6-1 · 사용자 승인) — 단계 열둘(7판: 「미리보기」 뒤 「건물주에게 바로 전할까요?」 더함)
const P = {
  place: "이 자리로 희망서를 쓸까요?", shop: "어떤 가게를 열어요?", price: "원하시는 임대조건을 작성해주세요.", term: "언제부터 쓰고 싶으세요?",
  run: "가게는 어떻게 운영돼요?", work: "건물에 손댈 일이 있나요?", party: "누가 계약하세요?", etc: "건물주에게 더 하고 싶은 말이 있나요?",
  review: "이대로 만들까요?", preview: "저장하고 건물주에게 건네세요", send: "건물주에게 바로 전할까요?", match: "건물주와 어디까지 왔나요?",
};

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
/** 금액 단계까지 가서 앞에서 적은 금액을 빈칸에 넣는다 — 저절로 넣지 않는다 */
const toPrice = async () => { await goToStep(P.price); fireEvent.click(screen.getByRole("button", { name: "빈칸에 넣기" })); };
const twin = (id: string, over: Partial<BuildingTwin> = {}) => ({ id, name: "성수동1가 656-103", road_addr: "서울특별시 성동구 합성로3길 3-5 (성수동1가)", lat: 37.5, lng: 127,
  floors: [{ lv: 3, area_m2: 30.2, rent_est_manwon: 78, unit_id: `vfu-${id}-3` }, { lv: 2, area_m2: 41.5, rent_est_manwon: null, unit_id: null },
    { lv: 1, area_m2: 33.8, rent_est_manwon: 220, unit_id: `vfu-${id}-1` }], ...over }) as unknown as BuildingTwin;

beforeEach(() => {
  Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: vi.fn(() => `blob:mock-${Math.random()}`) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); clearFlow(); clearPlanSummary(); window.sessionStorage.clear(); window.history.replaceState(null, "", "#/explore?track=proposal"); vi.mocked(makeBriefPdf).mockReset(); });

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

describe("Proposal — 방금 고른 자리는 이미 적혀 있다(2026-12-26 서비스 보고서 수정 7)", () => {
  const next = () => document.querySelector(".stepflow-next") as HTMLButtonElement;
  const four = () => ["건물·주소", "층", "호실", "전용 면적"].map((name) => input(name).value);

  it("열자마자 건물 · 주소 · 층 · 대장 면적이 있고 「다음」이 열려 있다 — 추정 월세는 참고로만", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    vi.spyOn(api, "getBuildingTwin").mockResolvedValue(twin("T1"));
    render(<ProposalConsole districtId="seoulsup" selection={{ districtId: "seoulsup", buildingId: "T1", buildingName: "성수동1가 656-103", unitId: "vfu-T1-1", requestId: 1 }} />);
    expect(four()).toEqual(["성수동1가 656-103", "1", "", ""]);        // 건물 자료를 받기 전에도 이름과 층은 있다
    expect(next().disabled).toBe(false);
    await waitFor(() => expect(four()).toEqual(["성수동1가 656-103 · 성동구 합성로3길 3-5 (성수동1가)", "1", "", "33.8"]));
    expect(screen.getByText("Page에서 고른 자리예요. 맞으면 바로 다음으로 가세요.", { exact: false })).toBeTruthy();
    expect(screen.getByText(/이 층 월세 추정\(220만원\)/)).toBeTruthy();
    fireEvent.click(next());
    fireEvent.change(input("업종"), { target: { value: "카페" } });
    await goToStep(P.price);
    expect([input("보증금(만 원)").value, input("월세(만 원)").value]).toEqual(["", ""]);
    expect(next().disabled).toBe(true);
  });

  it("단추가 아니라 위쪽 탭으로 와서 이름과 매물을 몰라도, 고른 건물의 자료와 함께 보던 층으로 채운다", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    vi.spyOn(api, "getBuildingTwin").mockResolvedValue(twin("T2"));
    const at = { districtId: "seoulsup", buildingId: "T2", buildingName: "고른 건물", requestId: 0 };
    const view = render(<ProposalConsole districtId="seoulsup" selection={at} floor={3} />);
    await waitFor(() => expect(four()).toEqual(["성수동1가 656-103 · 성동구 합성로3길 3-5 (성수동1가)", "3", "", "30.2"]));
    view.unmount();
    // 층을 고르지 않았으면 지어내지 않는다. 3D 에서 둘러본 영업 중인 층(2층)도 희망서의 층이 아니다
    for (const floor of [2, undefined]) {
      cleanup();
      render(<ProposalConsole districtId="seoulsup" selection={at} floor={floor} />);
      await waitFor(() => expect(four()[0]).toContain("성수동1가 656-103"));
      expect(four().slice(1)).toEqual(["", "", ""]);
    }
    expect(screen.getByText("Page에서 고른 건물을 넣어 뒀어요. 층은 직접 적어 주세요.")).toBeTruthy();
    expect(next().disabled).toBe(true);
  });
});

describe("Proposal — 건물주에게 건네는 한 장(2026-12-26 서비스 보고서 추가 2)", () => {
  const openSheet = () => fireEvent.click(screen.getByRole("button", { name: "건네는 한 장 미리 보기" }));

  it("첫 단계에서 바로 열리고, 「뒤로」나 「희망서로 돌아가기」로 닫아도 적던 값 · 단계가 그대로다", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    vi.spyOn(api, "getBuildingTwin").mockResolvedValue(twin("T1"));
    const sent = vi.spyOn(api, "sendStepCount").mockImplementation(() => {});
    render(<ProposalConsole districtId="seoulsup" selection={{ districtId: "seoulsup", buildingId: "T1", buildingName: "성수동1가 656-103", unitId: "vfu-T1-1", requestId: 1 }} />);
    await waitFor(() => expect(input("전용 면적").value).toBe("33.8"));
    fireEvent.change(input("호실"), { target: { value: "102" } });
    openSheet();
    const paper = screen.getByRole("region", { name: "건네는 한 장 미리 보기" });
    expect(paper.textContent).toContain("성수동1가 656-103 1층 102호");
    expect(paper.textContent).toContain("성동구 합성로3길 3-5");
    expect(paper.textContent).not.toContain("220");              // 추정 월세는 싣지 않는다
    expect(sent.mock.calls.flat()).toContain("sheet-open");
    window.history.back();
    await waitFor(() => expect(screen.queryByRole("region", { name: "건네는 한 장 미리 보기" })).toBeNull());
    expect(input("호실").value).toBe("102");
    openSheet();
    fireEvent.click(screen.getByRole("button", { name: "희망서로 돌아가기" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "건네는 한 장 미리 보기" })).toBeNull());
    expect(stepTitle()).toBe(P.place);
    expect(input("호실").value).toBe("102");
  });

  it("전하기 단계 — 건물주가 PlaceOS 에 올린 자리가 아니어도 건넬 한 장이 있다", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    window.history.replaceState(null, "", "#/explore?track=proposal&step=11");
    render(<ProposalConsole districtId="garosugil" />);
    await waitFor(() => expect(stepTitle()).toBe(P.send));
    expect(screen.getByText(/건물주가 PlaceOS 에 올린 매물이 아니에요/)).toBeTruthy();
    openSheet();
    expect(screen.getByRole("region", { name: "건네는 한 장 미리 보기" }).textContent).toContain("이미 계약되었거나 비어 있지 않다면 알려 주세요");
  });
});

describe("Proposal — 계약하기 전에 확인할 것(2026-12-26 서비스 보고서 추가 3)", () => {
  const box = () => screen.queryByRole("dialog", { name: "계약하기 전에 확인할 것" });
  // 받은 건물 자료는 화면을 오가도 남는다(flow/data) — 앞의 시험과 다른 건물 id 를 쓴다
  const uses = { district_id: "seoulsup", industries: { cafe: "카페·디저트" }, item: null, note: "", units: [
    { id: "vfu-C1-3", building_id: "C1", floor: 3, floor_label: "3F", certainty: "confirmed", area_m2: 30.2, purps: "일반음식점", answers: { cafe: { status: "needs_check", asks: 2 } } },
    { id: "vfu-C1-1", building_id: "C1", floor: 1, floor_label: "1F", certainty: "confirmed", area_m2: 33.8, purps: "소매점", answers: { cafe: { status: "needs_check", asks: 3 } } },
  ] } as unknown as UseCheckList;
  const at = (step: number) => window.history.replaceState(null, "", `#/explore?track=proposal&district=seoulsup&step=${step}`);
  const picked = { districtId: "seoulsup", buildingId: "C1", buildingName: "성수동1가 656-103", unitId: "vfu-C1-1", requestId: 1 };

  it("마지막 단계에서 열고, 고른 층의 용도 · 점검 답 · 희망서에 적은 금액이 이어진다 — 점검은 열 때만 묻는다", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    vi.spyOn(api, "getBuildingTwin").mockResolvedValue(twin("C1", { floors: [{ lv: 1, area_m2: 33.8, rent_est_manwon: 220, purps: "소매점" }] as unknown as BuildingTwin["floors"] }));
    const ask = vi.spyOn(api, "getUseChecks").mockResolvedValue(uses), sent = vi.spyOn(api, "sendStepCount").mockImplementation(() => {});
    flow({ goal: "start", industryKey: "cafe", districtId: "seoulsup", spaceId: null, spaceLabel: null, spaceAt: null, costs: {} });
    at(3);
    render(<ProposalConsole districtId="seoulsup" selection={picked} industryKey="cafe" industryLabel="카페·디저트" />);
    await waitFor(() => expect(stepTitle()).toBe(P.price));
    fireEvent.change(input("보증금(만 원)"), { target: { value: "5000" } });
    fireEvent.change(input("월세(만 원)"), { target: { value: "210" } });
    await waitFor(() => { at(12); fireEvent.popState(window); expect(stepTitle()).toBe(P.match); });
    expect(ask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "계약 전 확인 열기" }));
    await waitFor(() => expect(box()!.textContent).toContain("PlaceOS 점검 결과는 「확인 필요 3가지」예요."));      // 같은 건물의 다른 층 답이 아니다
    expect(ask).toHaveBeenCalledTimes(1);
    expect(box()!.textContent).toContain("성수동1가 656-103 1층, 카페·디저트.");
    expect(box()!.textContent).toContain("이 층 대장 용도: 소매점");
    expect(box()!.textContent).toContain("2억 6,000만원, 서울 기준 9억원 이하");
    expect(sent.mock.calls.flat()).toContain("contract-open");
    window.history.back();
    await waitFor(() => expect(box()).toBeNull());
    expect(stepTitle()).toBe(P.match);
  });

  it("양식의 층을 고쳐 적었으면 고른 층의 용도 · 월세 추정 · 점검 답을 붙이지 않는다", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    vi.spyOn(api, "getBuildingTwin").mockResolvedValue(twin("C1"));
    const ask = vi.spyOn(api, "getUseChecks").mockResolvedValue(uses);
    render(<ProposalConsole districtId="seoulsup" selection={picked} industryKey="cafe" industryLabel="카페·디저트" />);
    await waitFor(() => expect(input("전용 면적").value).toBe("33.8"));
    fireEvent.change(input("층"), { target: { value: "2" } });
    await waitFor(() => { at(12); fireEvent.popState(window); expect(stepTitle()).toBe(P.match); });
    fireEvent.click(screen.getByRole("button", { name: "계약 전 확인 열기" }));
    expect(box()!.textContent).toContain("성수동1가 656-103 2층, 카페·디저트.");
    expect(box()!.textContent).not.toContain("이 층 대장 용도");
    expect(box()!.textContent).not.toContain("점검 결과는");
    expect(screen.queryByRole("button", { name: /추정 월세/ })).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("Proposal — 한 페이지씩 입점 희망서", () => {
  it("열두 단계가 이 순서로 이어지고 첫 화면은 「이 자리로 희망서를 쓸까요?」다 — 지도 · 쪽 목록이 없다", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    render(<ProposalConsole districtId="garosugil" />);
    expect(stepTitle()).toBe(P.place);
    expect(screen.getByRole("list", { name: "입점 희망서 진행" }).querySelectorAll("li").length).toBe(12);
    expect(screen.queryByRole("navigation", { name: "입점 희망" })).toBeNull();
    // 필수 칸이 비면 「다음」이 잠기고 이유를 말한다
    expect((document.querySelector(".stepflow-next") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("건물과 층을 적어야 다음으로 갈 수 있어요")).toBeTruthy();
    fireEvent.change(input("건물·주소"), { target: { value: "합성빌딩" } });
    fireEvent.change(input("층"), { target: { value: "2" } });
    expect((document.querySelector(".stepflow-next") as HTMLButtonElement).disabled).toBe(false);
    // PlaceOS 에 올리는 길(#/brief)은 첫 단계에 그대로 있다
    expect(screen.getByRole("link", { name: /PlaceOS 에 입점 희망서 올리기/ }).getAttribute("href")).toBe("#/brief");
  });

  it("흐름 답 · 같은 층 건물주 확인 매물 · Plan 요약으로 채우고, 매물 금액은 내 희망 금액에 넣지 않는다", async () => {
    flow();
    savePlanSummary({ ownership: "franchise", menuNames: ["아메리카노", "라떼"], openDays: 26, hoursPerDay: 10, avgPrice: 5200, costRate: 0.31,
      fixedMonthly: 620, equipment: [], requiredDaily: 87, industryFoodRate: null, place: null });
    const listings = vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 2, notice: "", items: [
      listing({ id: "L3", floor: 3, unit_label: "301호" }),
      listing({ id: "L2", floor: 2, unit_label: "201호" }),
    ] });
    const me = vi.spyOn(api, "getMe");
    render(<ProposalConsole districtId="garosugil" industryLabel="카페·디저트" />);
    expect(listings).toHaveBeenCalledWith({ building_id: "B1" });
    await waitFor(() => expect(input("건물·주소").value).toBe("합성빌딩 · 서울 강남구 합성로 1"));
    expect(input("층").value).toBe("2");
    expect(input("호실").value).toBe("201");
    expect(input("전용 면적").value).toBe("66.1");
    await goToStep(P.shop);
    expect(input("업종").value).toBe("카페·디저트");
    expect(input("주로 파는 것").value).toBe("아메리카노 · 라떼");
    expect((screen.getByRole("radio", { name: "가맹점" }) as HTMLInputElement).checked).toBe(true);
    await toPrice();
    expect(input("보증금(만 원)").value).toBe("3000");      // 흐름 답 — 매물의 5,000 이 아니다
    expect(input("월세(만 원)").value).toBe("300");         // 흐름의 월세 상한 — 매물의 280 이 아니다
    expect(screen.getByText(/이 매물\(건물주가 적은 값\)/)).toBeTruthy();   // 건물주가 적은 값은 참고 줄에만
    expect(me).not.toHaveBeenCalled();                     // 로그인 전에는 계정을 부르지 않는다
    // 관리비는 흐름 답이 없어 건물주가 적은 값
    expect(input("관리비(만 원)").value).toBe("15");
    // 입주 시기를 적고 계약 주체까지 가면 처음 창업(흐름의 목적)이 「예비 창업자」로 채워져 있다
    await goToStep(P.term);
    fireEvent.click(screen.getByRole("radio", { name: "2년" }));
    fireEvent.change(input("입주 희망 연도"), { target: { value: "2027" } });
    fireEvent.change(input("입주 희망 월"), { target: { value: "3" } });
    await goToStep(P.party);
    expect((screen.getByRole("radio", { name: "예비 창업자" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /건물주와 직접/ }));
    await goToStep(P.review);
    expect(screen.getByRole("region", { name: "자동으로 넣지 않는 값" }).textContent).toContain("87개");
  });

  it("Page 에서 다른 건물을 골랐으면 흐름의 자리(이름 · 층)를 섞지 않는다", async () => {
    flow();
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    render(<ProposalConsole districtId="garosugil" selection={{ districtId: "garosugil", buildingId: "B9", buildingName: "다른빌딩", unitId: "vfu-B9-4", requestId: 1 }} />);
    await waitFor(() => expect(api.listDirectListings).toHaveBeenCalledWith({ building_id: "B9" }));
    expect(input("건물·주소").value).toBe("다른빌딩");
    expect(input("층").value).toBe("4");
    // 이름을 모르는 선택(「고른 건물」)이면 흐름의 다른 건물 이름을 쓰지 않고 비워 둔다
    cleanup();
    render(<ProposalConsole districtId="garosugil" selection={{ districtId: "garosugil", buildingId: "B9", buildingName: "고른 건물", requestId: 0 }} />);
    expect(input("건물·주소").value).toBe("");
    expect(input("층").value).toBe("");
  });

  it("같은 건물이라도 고른 층의 매물이 없으면 다른 층 매물로 채우지 않는다", async () => {
    flow({ spaceId: "vfu-B1-5", spaceLabel: "합성빌딩 5층" });
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 1, notice: "", items: [listing({ floor: 2 })] });
    render(<ProposalConsole districtId="garosugil" />);
    await waitFor(() => expect(api.listDirectListings).toHaveBeenCalled());
    expect(input("층").value).toBe("5");
    expect(input("호실").value).toBe("");
    expect(input("건물·주소").value).toBe("합성빌딩");
  });

  it("흐름에서 답한 영업 시간 · 파는 것을 채운다 — 24시간은 0~24시, 자정에 닫으면 24시(2026-12-22)", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    for (const [open, close, want] of [[18, 2, ["18", "2"]], [9, 0, ["9", "24"]], [7, 7, ["0", "24"]], [9, null, ["9", ""]]] as const) {
      flow({ target: { open, close, item: "bar-pub", itemLabel: "호프·맥주" } });
      render(<ProposalConsole districtId="garosugil" industryLabel="술집" />);
      await goToStep(P.shop);
      expect(input("주로 파는 것").value).toBe("호프·맥주");
      await toPrice();
      await goToStep(P.term);
      fireEvent.click(screen.getByRole("radio", { name: "2년" }));
      fireEvent.change(input("입주 희망 연도"), { target: { value: "2027" } });
      fireEvent.change(input("입주 희망 월"), { target: { value: "3" } });
      await goToStep(P.run);
      expect([input("영업 시작 시").value, input("영업 끝 시").value]).toEqual(want);
      cleanup();
      window.history.replaceState(null, "", "#/explore?track=proposal");
    }
  });

  it("지도의 「내 사업」이 다른 업종이면 앞 업종의 영업 시간을 채우지 않는다 — 직접 적은 업종은 적은 말까지 같아야 같은 업종이다(2026-12-23)", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    savePlanSummary({ ownership: "independent", menuNames: [], openDays: 26, hoursPerDay: 10, avgPrice: null, costRate: null, fixedMonthly: null, equipment: [],
      requiredDaily: null, industryFoodRate: null, place: null });
    for (const [industryKey, industryLabel, close, want] of [["other", "도자기 공방", 22, ["11", "22"]], ["other", "도자기 공방", null, ["11", ""]],
      ["other", "꽃 작업실", 22, ["", ""]], ["cafe", "카페·디저트", 22, ["", ""]]] as const) {
      flow({ industryKey: "other", customIndustry: "도자기 공방", target: { open: 11, close } });
      render(<ProposalConsole districtId="garosugil" industryKey={industryKey} industryLabel={industryLabel} />);
      await toPrice();
      await goToStep(P.term);
      fireEvent.click(screen.getByRole("radio", { name: "2년" }));
      fireEvent.change(input("입주 희망 연도"), { target: { value: "2027" } });
      fireEvent.change(input("입주 희망 월"), { target: { value: "3" } });
      await goToStep(P.run);
      expect([input("영업 시작 시").value, input("영업 끝 시").value], industryLabel).toEqual(want);
      // 참고 줄 「몇 시부터인지는 … 비워 둬요」는 정말 비웠을 때만
      expect(document.body.textContent).toContain("하루 10시간");
      expect(document.body.textContent!.includes("몇 시부터인지는"), industryLabel).toBe(want[0] === "");
      cleanup();
      window.history.replaceState(null, "", "#/explore?track=proposal");
    }
  });

  it("후보 상권을 오가면 앞 상권에서 고른 자리로 채우지 않는다(2026-12-22)", async () => {
    flow({ districtId: "seongsu" });      // 흐름의 자리는 성수 것인데 지금 보는 상권은 가로수길이다
    const listings = vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 1, notice: "", items: [listing({})] });
    render(<ProposalConsole districtId="garosugil" header={<p>고른 상권 줄</p>} />);
    expect(screen.getByText("고른 상권 줄")).toBeTruthy();
    expect(input("건물·주소").value).toBe("");
    expect(input("층").value).toBe("");
    expect(listings).not.toHaveBeenCalled();
  });

  it("앞 상권의 자리에서 들은 금액은 다른 상권의 희망서에 넣지 않는다 — 월세 상한은 창업자의 예산이라 그대로 쓴다(2026-12-22)", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    const amounts = () => ["보증금(만 원)", "월세(만 원)", "관리비(만 원)"].map((name) => input(name).value);
    for (const [districtId, rentCap, want] of [["garosugil", 250, ["3000", "250", "25"]], ["garosugil", null, ["3000", "240", "25"]],
      ["seongsu", 250, ["", "250", ""]], ["seongsu", null, ["", "", ""]]] as const) {
      flow({ rentCap, costs: { deposit: 3000, rent: 240, maintenance: 25 }, target: { itemLabel: "커피·음료" } });     // 가로수길 자리에서 들은 금액이다
      render(<ProposalConsole districtId={districtId} industryLabel="카페·디저트"
        selection={{ districtId, buildingId: "B9", buildingName: "다른빌딩", unitId: "vfu-B9-4", requestId: 1 }} />);
      await goToStep(P.price);
      expect(amounts(), `${districtId} · 저절로 넣지 않는다`).toEqual(["", "", ""]);
      if (want.some(Boolean)) await toPrice();
      else expect(screen.queryByRole("button", { name: "빈칸에 넣기" })).toBeNull();
      expect(amounts(), `${districtId} · 상한 ${rentCap}`).toEqual(want);
      cleanup();
      window.history.replaceState(null, "", "#/explore?track=proposal");
    }
  });

  it("찾는 자리에서 답한 월세 상한도 창업자의 예산이다 — 빈 자리 목록에서 따로 정한 상한이 있으면 그것이 먼저다(2026-12-24)", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    for (const [rentCap, want] of [[null, "500"], [250, "250"]] as const) {
      flow({ rentCap, spot: { rentCap: 500 }, costs: { rent: 240 }, target: { itemLabel: "커피·음료" } });
      render(<ProposalConsole districtId="garosugil" industryLabel="카페·디저트"
        selection={{ districtId: "garosugil", buildingId: "B9", buildingName: "다른빌딩", unitId: "vfu-B9-4", requestId: 1 }} />);
      await goToStep(P.price);
      expect(screen.getByText(/앞에서 적은 금액이 있어요/).textContent).toContain(`월세 상한 ${want}만원`);      // 상한을 희망 월세처럼 읽히게 두지 않는다
      await toPrice();
      expect(input("월세(만 원)").value).toBe(want);
      cleanup();
      window.history.replaceState(null, "", "#/explore?track=proposal");
    }
  });

  it("건물주 확인 매물에서 옮겨 적은 금액은 그 매물의 상권 희망서에만 넣는다 — 흐름에서 보던 상권이 달라도(2026-12-22)", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    for (const [flowDistrict, districtId, want, listingDistrictId] of [["garosugil", "seongsu", "3000", "seongsu"], ["garosugil", "garosugil", "", "seongsu"],
      [null, "seongsu", "3000", "seongsu"], [null, "garosugil", "", "seongsu"], ["garosugil", "garosugil", "", "unknown"]] as const) {
      flow({ districtId: flowDistrict, spaceId: null, spaceLabel: null, spaceAt: null, rentCap: null, costs: { deposit: 3000, rent: 250, maintenance: 20, premium: 0, listingDistrictId } });
      render(<ProposalConsole districtId={districtId} industryLabel="카페·디저트"
        selection={{ districtId, buildingId: "B9", buildingName: "다른빌딩", unitId: "vfu-B9-4", requestId: 1 }} />);
      await goToStep(P.shop);
      fireEvent.change(input("주로 파는 것"), { target: { value: "커피" } });
      if (want) await toPrice(); else await goToStep(P.price);
      expect(input("보증금(만 원)").value, `흐름 ${flowDistrict} · 희망서 ${districtId}`).toBe(want);
      cleanup();
      window.history.replaceState(null, "", "#/explore?track=proposal");
    }
  });

  it("건너뛸 수 있는 단계(운영 · 공사 · 기타)에는 「건너뛰기」가 있고 필수 단계에는 없다", async () => {
    flow();
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    render(<ProposalConsole districtId="garosugil" industryLabel="카페" />);
    expect(screen.queryByRole("button", { name: "건너뛰기" })).toBeNull();
    await toPrice();
    await goToStep(P.term);
    fireEvent.click(screen.getByRole("radio", { name: "2년" }));
    fireEvent.change(input("입주 희망 연도"), { target: { value: "2027" } });
    fireEvent.change(input("입주 희망 월"), { target: { value: "3" } });
    fireEvent.click(document.querySelector(".stepflow-next")!);
    expect(stepTitle()).toBe(P.run);
    fireEvent.click(screen.getByRole("button", { name: "건너뛰기" }));
    expect(stepTitle()).toBe(P.work);
    fireEvent.click(screen.getByRole("button", { name: "건너뛰기" }));
    expect(stepTitle()).toBe(P.party);
    expect(screen.queryByRole("button", { name: "건너뛰기" })).toBeNull();
  });

  it("주소의 step 으로 이대로 만들까요? 를 바로 열면 빈 필수 칸이 목록에 뜨고, 눌러서 그 칸을 묻는 단계로 간다 — PDF 는 잠겨 있다", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    window.history.replaceState(null, "", "#/explore?track=proposal&district=garosugil&step=9");
    render(<ProposalConsole districtId="garosugil" />);
    await waitFor(() => expect(stepTitle()).toBe(P.review));
    expect(document.querySelectorAll(".bf-review li.is-missing").length).toBe(10);
    expect((screen.getByRole("button", { name: "입점 희망서 PDF 파일 작성" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getAllByRole("button", { name: /비어 있어요 · 적으러 가기/ })[0]);
    expect(stepTitle()).toBe(P.place);
  });

  it("다 채우면 PDF → 미리보기 → 매칭 · 계약 현황 → Plan 으로 이어진다", async () => {
    flow();
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    vi.mocked(makeBriefPdf).mockResolvedValue({ blob: new Blob(["%PDF"]), name: "희망서.pdf", pages: [new Blob(["x"])] });
    const onOpenPlan = vi.fn();
    render(<ProposalConsole districtId="garosugil" industryLabel="카페" onOpenPlan={onOpenPlan} />);
    await toPrice();
    await goToStep(P.term);
    fireEvent.click(screen.getByRole("radio", { name: "2년" }));
    fireEvent.change(input("입주 희망 연도"), { target: { value: "2027" } });
    fireEvent.change(input("입주 희망 월"), { target: { value: "3" } });
    await goToStep(P.party);
    // 계약 방법을 안 골랐으면 「다음」이 잠긴다
    expect((document.querySelector(".stepflow-next") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /건물주와 직접/ }));
    await goToStep(P.review);
    expect(document.querySelectorAll(".bf-review li.is-missing").length).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "입점 희망서 PDF 파일 작성" }));
    await waitFor(() => expect(stepTitle()).toBe(P.preview));
    expect(screen.getByRole("img", { name: "입점 희망서 1쪽" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "컴퓨터에 저장 (PDF)" })).toBeTruthy();
    fireEvent.click(document.querySelector(".stepflow-next")!);
    expect(stepTitle()).toBe(P.send);       // 7판: 건물주 확인 매물이 없으면 보낼 곳이 없다고 말하고 PDF 길로 돌려보낸다
    expect(screen.getByText(/이 자리는 건물주가 PlaceOS 에 올린 매물이 아니에요/)).toBeTruthy();
    fireEvent.click(document.querySelector(".stepflow-next")!);
    expect(stepTitle()).toBe(P.match);
    // 「매칭 · 계약 현황」 끝에서 계약을 맺었다면 Plan 으로
    fireEvent.click(document.querySelector(".stepflow-next")!);
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
  });

  it("PDF 를 아직 안 만들었으면 미리보기 단계는 만들러 돌아가는 길을 준다 · 주소의 step 으로 바로 열어도 그 단계다", async () => {
    vi.spyOn(api, "listDirectListings").mockResolvedValue({ n: 0, notice: "", items: [] });
    window.history.replaceState(null, "", "#/explore?track=proposal&district=garosugil&step=10");
    render(<ProposalConsole districtId="garosugil" />);
    await waitFor(() => expect(stepTitle()).toBe(P.preview));
    expect(screen.getByText(/아직 PDF 를 만들지 않았어요/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "← 이대로 만들까요?로" }));
    expect(stepTitle()).toBe(P.review);
  });
});
