/**
 * Plan 「건물주 공유」(2026-11-29) — 정한 인테리어 · 시설 · 장비를 건물주가 미리 알도록 PDF 안내서로 만든다.
 * PDF 그리기(캔버스)는 jsdom 에 없어 가짜로 바꾼다 — 실제 쪽은 실화면 몫. 건물 · 메뉴 이름은 테스트 전용 합성값이다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import PlanShare from "./PlanShare";
import { makeFormPdf, saveBriefPdf } from "@/lib/briefPdf";
import { emptyInteriorState, type InteriorPlanState } from "@/lib/planNotice";
import { savePlanSummary, clearPlanSummary } from "@/lib/planSummary";

vi.mock("@/lib/briefPdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/briefPdf")>()),
  makeFormPdf: vi.fn(),
  saveBriefPdf: vi.fn(),
}));

const interior = (over: Partial<InteriorPlanState> = {}): InteriorPlanState => ({
  ...emptyInteriorState(), industry: "카페", strategy: "가성비", keywords: ["우드톤"], layout: ["좌석 18석"], direction: "기본", scope: "미정", reuse: "미확인", ...over,
});
const pdf = { blob: new Blob(["%PDF"]), name: "안내서.pdf", pages: [new Blob(["x"])] };

beforeEach(() => {
  clearPlanSummary();
  Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: vi.fn(() => `blob:mock-${Math.random()}`) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: vi.fn() });
  vi.mocked(makeFormPdf).mockReset(); vi.mocked(saveBriefPdf).mockReset();
});
afterEach(() => cleanup());

const make = () => screen.getByRole("button", { name: /건물주 공유 PDF 파일 작성/ }) as HTMLButtonElement;

describe("건물주 공유", () => {
  it("건물 · 층은 고른 자리로 미리 채우고, 건물주가 알아야 할 것이 없으면 PDF 를 만들 수 없다", () => {
    render(<PlanShare place="합성빌딩" floor="2" interior={emptyInteriorState()} />);
    expect((screen.getByRole("textbox", { name: "건물·주소" }) as HTMLInputElement).value).toBe("합성빌딩");
    expect((screen.getByRole("textbox", { name: "층" }) as HTMLInputElement).value).toBe("2");
    expect(make().disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("하나는 있어야 해요");
    fireEvent.click(screen.getByRole("checkbox", { name: "배기(후드·덕트)" }));
    expect(make().disabled).toBe(false);
  });

  it("자리를 모르면 건물 · 주소를 직접 적어야 만들 수 있다 — 지어내 채우지 않는다", () => {
    render(<PlanShare place="" floor="" interior={interior()} />);
    expect(make().disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("건물 · 주소를 적어야");
    fireEvent.change(screen.getByRole("textbox", { name: "건물·주소" }), { target: { value: "합성빌딩 · 서울 강남구 합성로 1" } });
    expect(make().disabled).toBe(false);
  });

  it("인테리어에서 정한 값과 메뉴 설정의 이름 · 장비를 보여 주고, 메뉴를 고치면 따라온다", async () => {
    render(<PlanShare place="합성빌딩" floor="2" interior={interior()} />);
    expect(screen.getByText("#우드톤")).toBeTruthy();
    expect(screen.getByText("좌석 18석")).toBeTruthy();
    expect(screen.getAllByText("아직 적지 않았어요").length).toBe(2);
    act(() => savePlanSummary({ ownership: "franchise", menuNames: ["아메리카노"], openDays: 26, hoursPerDay: 10, avgPrice: 5200, costRate: 0.3,
      fixedMonthly: 600, equipment: ["에스프레소 머신"], requiredDaily: 80, place: "합성빌딩 2F", industryFoodRate: 35 }));
    await waitFor(() => expect(screen.getByText("에스프레소 머신")).toBeTruthy());
    expect(screen.getByText("아메리카노")).toBeTruthy();
    expect(screen.getByText("가맹점")).toBeTruthy();
    // 나만 보는 값은 화면에도 없다 — 이 쪽은 건물주에게 건넬 내용만 다룬다
    expect(screen.queryByText(/5,?200/)).toBeNull();
    expect(screen.queryByText(/본전/)).toBeNull();
  });

  it("PDF 로 만들면 건물주 확인 줄이 있는 안내서 틀로 만들고, 미리본 뒤 저장한다 — PlaceOS 는 대신 보내지 않는다", async () => {
    vi.mocked(makeFormPdf).mockResolvedValue(pdf);
    vi.mocked(saveBriefPdf).mockResolvedValue("picked");
    render(<PlanShare place="합성빌딩" floor="2" interior={interior()} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "배기(후드·덕트)" }));
    fireEvent.change(screen.getByRole("textbox", { name: "옮기거나 바꾸는 시설" }), { target: { value: "칸막이 철거" } });
    fireEvent.change(screen.getByRole("textbox", { name: "작성자" }), { target: { value: "합성 창업자" } });
    fireEvent.click(make());
    const preview = await screen.findByRole("dialog", { hidden: true });
    expect(preview.textContent).toContain("건물주 공유 PDF 미리보기");
    expect(preview.textContent).toContain("초기 투자");
    const [model, name, title, opt] = vi.mocked(makeFormPdf).mock.calls[0];
    expect(name).toMatch(/^인테리어시설_사전안내서_합성빌딩_2층_\d{8}\.pdf$/);
    expect(title).toBe("인테리어·시설 사전 안내서");
    expect(opt).toMatchObject({ ownerAck: true, signer: "합성 창업자", title: "인테리어·시설 사전 안내서" });
    const text = JSON.stringify(model);
    expect(text).toContain("■ 배기(후드·덕트)");
    expect(text).toContain("칸막이 철거");
    fireEvent.click(screen.getByRole("button", { name: "컴퓨터에 저장 (PDF)" }));
    await waitFor(() => expect(screen.getAllByText(/컴퓨터에 저장했어요 — 안내서.pdf/).length).toBeGreaterThan(0));
  });

  it("저장 창을 닫으면 저장했다고 말하지 않는다", async () => {
    vi.mocked(makeFormPdf).mockResolvedValue(pdf);
    vi.mocked(saveBriefPdf).mockResolvedValue("cancelled");
    render(<PlanShare place="합성빌딩" floor="2" interior={interior()} />);
    fireEvent.click(make());
    await screen.findByRole("dialog", { hidden: true });
    fireEvent.click(screen.getByRole("button", { name: "컴퓨터에 저장 (PDF)" }));
    await waitFor(() => expect(screen.getAllByText(/저장하지 않았어요/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/저장했어요 —/)).toBeNull();
  });

  it("앞 단계로 가는 길(인테리어 · 메뉴 설정에서 고치기)을 준다", () => {
    const go = vi.fn();
    render(<PlanShare place="합성빌딩" floor="2" interior={interior()} onGo={go} />);
    fireEvent.click(screen.getByRole("button", { name: "← 상권 맞춤 인테리어에서 고치기" }));
    fireEvent.click(screen.getByRole("button", { name: "← 메뉴 설정에서 고치기" }));
    expect(go.mock.calls.map((c) => c[0])).toEqual(["interior", "menu"]);
  });
});
