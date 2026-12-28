/** 건물주에게 건네는 한 장(2026-12-26 서비스 보고서 추가 2) — 적은 값만 싣고, 확인하지 않은 자리라는 말이 늘 있고, 뽑는 것은 창업자다 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { emptyFlow, type SpotAnswers } from "@/flow/state";
import { emptyBrief, type BriefValues } from "@/lib/briefPdf";
import * as api from "@/lib/api";
import OwnerSheet from "./OwnerSheet";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const noSpot = emptyFlow().spot;
const spot: SpotAnswers = { ...noSpot, floor: "first", area: "10_20", rentCap: 500 };
const open = (over: Partial<BriefValues> = {}, asked = spot) =>
  render(<OwnerSheet values={{ ...emptyBrief(), building: "성수동1가 656-103 · 성동구 합성로 1", floor: "1", industry: "카페·디저트", sells: "커피·음료", ...over }} spot={asked} onClose={() => {}} />);
/** 화면의 미리 보기(뽑을 것은 body 에 한 벌 더 있다) */
const paper = () => within(screen.getByRole("region", { name: "건네는 한 장 미리 보기" }));
const row = (name: string) => paper().queryByRole("row", { name: new RegExp(`^${name}`) })?.querySelector("td")?.textContent ?? null;

describe("건물주에게 건네는 한 장", () => {
  it("희망서에 적은 값을 그대로 싣고, 안 적은 금액 · 날짜 · 연락처는 손으로 적게 비워 둔다", () => {
    open({ open: "9", close: "21" });
    expect(row("희망 자리")).toBe("성수동1가 656-103 1층성동구 합성로 1");
    expect(row("하려는 가게")).toBe("카페·디저트, 커피·음료");
    expect(row("찾는 조건")).toBe("1층, 10~20평, 월 500만원까지");
    expect(row("바라는 임대 조건")).toBe("보증금 ________만원, 월세 ________만원");
    expect(row("입주 희망")).toBe("______년 ____월");
    expect(row("영업 시간")).toBe("9시~21시");
    expect(row("연락")).toBe("_".repeat(20));
    expect(screen.getByText(/추정 월세를 넣지 않아요/)).toBeTruthy();
  });

  it("창업자가 적은 금액 · 연락처는 들어간다", () => {
    open({ deposit: "5000", rent: "210", year: "2027", month: "3", name: "홍길동", contact: "a@b.kr" });
    expect(row("바라는 임대 조건")).toBe("보증금 5,000만원, 월세 210만원");
    expect(row("입주 희망")).toBe("2027년 3월");
    expect(row("연락")).toBe("홍길동 · a@b.kr");
    expect(screen.getByText("바라는 임대 조건은 희망서 3단계에 적은 값이에요.")).toBeTruthy();
  });

  it("넣을 내용은 고른 것만 들어간다 — 준비한 정도는 고를 때만, 답하지 않은 것은 고를 칸도 없다", () => {
    open({ party: "예비 창업자" }, noSpot);
    expect(screen.queryByRole("checkbox", { name: /찾는 조건/ })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /영업 시간/ })).toBeNull();
    expect(row("준비한 정도")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /준비한 정도/ }));
    expect(row("준비한 정도")).toBe("사업자등록 전, 자금 준비 ____%");
    fireEvent.click(screen.getByRole("checkbox", { name: /연락 칸/ }));
    expect(row("연락")).toBeNull();
  });

  it("확인하지 않은 빈 층이라는 말 · 답할 주소 · 수수료가 없다는 말은 늘 있다", () => {
    open();
    expect(paper().getByText(/이미 계약되었거나 비어 있지 않다면 알려 주세요/)).toBeTruthy();
    expect(paper().getByText(/현장에서 확인하지 않았습니다/)).toBeTruthy();
    expect(paper().getByText(/PlaceOS는 조건을 조율하거나 계약을 권하지 않습니다/)).toBeTruthy();
    expect(paper().getByText(/placeos\.co\.kr\/#\/owner/)).toBeTruthy();
    expect(paper().getByRole("img", { name: "건물주 화면으로 가는 QR 코드" })).toBeTruthy();
  });

  it("뽑을 종이는 화면의 것과 같고, 누르면 인쇄 창을 열고 한 번 센다", () => {
    const print = vi.fn(), sent = vi.spyOn(api, "sendStepCount").mockImplementation(() => {});
    vi.stubGlobal("print", print);
    open();
    expect(document.querySelector("body > .osheet-print .osheet-paper")!.innerHTML).toBe(document.querySelector(".osheet-view .osheet-paper")!.innerHTML);
    fireEvent.click(screen.getByRole("button", { name: "인쇄하거나 PDF로 저장" }));
    expect(print).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls).toEqual([["sheet-print"]]);
    vi.unstubAllGlobals();
  });
});
