/** 계약하기 전에 확인할 것(2026-12-26 서비스 보고서 추가 3) — 보호 범위는 적은 금액으로만 가르고, 추정 월세는 누를 때만 들어가고, 표시는 자리마다 이 브라우저에 남는다 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as api from "@/lib/api";
import { contractMarks } from "@/lib/placeMarks";
import ContractCheck, { type ContractPlace } from "./ContractCheck";

afterEach(() => { cleanup(); contractMarks.clear(); vi.restoreAllMocks(); });

const PLACE: ContractPlace = { key: "B1:1", name: "성수동1가 656-103", floor: "1F", use: "소매점", rentEst: 220.4, answer: "확인 필요 3가지" };
const open = (over: Partial<Parameters<typeof ContractCheck>[0]> = {}) => {
  cleanup();
  render(<ContractCheck place={PLACE} trade="카페·디저트" tradeKey="cafe" onClose={() => {}} {...over} />);
};
const money = (name: "보증금(만원)" | "월세(만원)") => screen.getByRole("textbox", { name }) as HTMLInputElement;
const type = (name: "보증금(만원)" | "월세(만원)", value: string) => fireEvent.change(money(name), { target: { value } });
const result = () => screen.getByRole("status").textContent!;
const marks = () => [...document.querySelectorAll(".cc-law li i")].map((el) => el.textContent).join("");
const box = (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;

describe("계약하기 전에 확인할 것", () => {
  it("월세를 적기 전에는 보호 범위를 말하지 않고, 추정 월세는 누를 때만 들어간다", () => {
    open();
    expect(money("월세(만원)").value).toBe("");
    expect(result()).toBe("월세를 넣으면 어떤 보호가 적용되는지 보여요.");
    fireEvent.click(screen.getByRole("button", { name: "추정 월세 220만원으로 보기" }));
    expect(money("월세(만원)").value).toBe("220");
    expect(result()).toContain("2억 2,000만원, 서울 기준 9억원 이하");
    expect(marks()).toBe("✓✓✓✓✓");
    open({ place: { key: "" } });
    expect(screen.queryByRole("button", { name: /추정 월세/ })).toBeNull();
  });

  it("보증금 + 월세 × 100 이 딱 9억원이면 이하고, 넘으면 5% 상한과 확정일자 순위만 빠진다 — 나머지 셋은 그대로 지켜진다", () => {
    open();
    type("보증금(만원)", "10000");
    type("월세(만원)", "800");
    expect(result()).toContain("9억원, 서울 기준 9억원 이하");
    expect(marks()).toBe("✓✓✓✓✓");
    type("월세(만원)", "801");
    expect(result()).toContain("9억 100만원, 서울 기준 9억원 초과");
    expect(marks()).toBe("✓✓✓✕✕");
    expect(result()).toContain("5% 상한은 적용되지 않아요");
    expect(result()).toContain("돌려받는 권리는 적용되지 않아요");
    expect(result()).toContain("월세가 석 달 치 밀린 적이 있으면");
  });

  it("희망서에 적은 금액으로 열고, 그 금액은 이 브라우저에도 저장하지 않는다", () => {
    open({ deposit: "5000", rent: "210" });
    expect([money("보증금(만원)").value, money("월세(만원)").value]).toEqual(["5,000", "210"]);
    expect(result()).toContain("2억 6,000만원");
    fireEvent.click(box(/^등기부등본/));
    expect(window.localStorage.getItem("placeos.contract.v1")).toBe('{"B1:1":["registry"]}');
  });

  it("소수점을 지우지 않고, 읽지 못하는 금액은 비워 둔다 — 82.5만원이 825만원이 되면 보호 범위가 뒤집힌다", () => {
    open({ deposit: "10,000", rent: "82.5" });
    expect([money("보증금(만원)").value, money("월세(만원)").value]).toEqual(["10,000", "82.5"]);
    expect(result()).toContain("1억 8,250만원, 서울 기준 9억원 이하");
    type("월세(만원)", "1234.");                            // 적는 도중의 점도 남는다
    expect(money("월세(만원)").value).toBe("1,234.");
    type("월세(만원)", "82.55.5");
    expect(money("월세(만원)").value).toBe("82.55");
    expect(result()).toContain("1억 8,255만원");
    open({ deposit: "1억", rent: "협의" });
    expect([money("보증금(만원)").value, money("월세(만원)").value]).toEqual(["", ""]);
  });

  it("표시는 자리마다 남고, 켤 때만 한 번 센다 — 지우면 처음부터다", () => {
    const sent = vi.spyOn(api, "sendStepCount").mockImplementation(() => {});
    open();
    fireEvent.click(box(/^건축물대장/));
    fireEvent.click(box(/^원상회복/));
    open();
    expect([box(/^건축물대장/).checked, box(/^원상회복/).checked, box(/^관리비 내역/).checked]).toEqual([true, true, false]);
    fireEvent.click(box(/^건축물대장/));
    expect(contractMarks.load("B1:1")).toEqual(["restore"]);
    expect(sent.mock.calls).toEqual([["contract-check"], ["contract-check"]]);
    open({ place: { ...PLACE, key: "B1:3" } });
    expect(screen.getAllByRole("checkbox").every((el) => !(el as HTMLInputElement).checked)).toBe(true);
    contractMarks.clear();
    open();
    expect(box(/^원상회복/).checked).toBe(false);
  });

  it("그 층의 용도 · 점검 답 · 업종을 맡는 부서를 잇고, 모르면 지어내지 않는다", () => {
    open();
    expect(box(/^건축물대장/).closest("label")!.textContent).toContain("이 층 대장 용도: 소매점");
    const permit = () => box(/영업신고나 등록이 되는지/).closest("label")!.textContent;
    expect(permit()).toBe("카페·디저트 영업신고나 등록이 되는지PlaceOS 점검 결과는 「확인 필요 3가지」예요. 건축과와 위생과에 주소와 층을 말하고 물어봐요.");
    open({ place: { key: "" }, trade: "", tradeKey: null });
    expect(permit()).toBe("내 업종 영업신고나 등록이 되는지건축과와 그 업종을 맡는 부서에 주소와 층을 말하고 물어봐요.");
    expect(document.body.textContent).not.toContain("이 층 대장 용도");
  });

  it("확인할 것은 열 가지고, 안내일 뿐이라는 말 · 확인한 날짜 · 물어볼 곳이 있다", () => {
    open();
    expect(screen.getAllByRole("checkbox")).toHaveLength(10);
    expect(screen.getByText(/법률 판단이 아니고/)).toBeTruthy();
    expect(screen.getByText(/법과 제도는 2026년 12월 27일에 확인했어요/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "1600-0700" }).getAttribute("href")).toBe("tel:1600-0700");
    expect(screen.getByRole("link", { name: /상가건물 임대차 안내/ }).getAttribute("rel")).toBe("noopener noreferrer");
  });
});
