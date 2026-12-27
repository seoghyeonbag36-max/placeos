import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { clearCosts, keptWithCosts } from "@/lib/needSales";
import { installFetchStub } from "@/test/fetchStub";
import { RequiredSales } from "./RequiredSales";
import { REQUIRED_SALES_CITIES } from "./spaces";

const field = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: RegExp, value: string) => fireEvent.change(field(label), { target: { value } });
const fill = (price: string, variable: string, fixed: string, days: string) => {
  type(/판매 1건당 평균 금액/, price);
  type(/재료비·수수료/, variable);
  type(/월 기타 고정비/, fixed);
  type(/한 달 영업일/, days);
};
const result = () => screen.queryByLabelText("요구 판매량 결과");

beforeEach(clearCosts);

describe("요구 판매량", () => {
  it("고양·파주에서 먼저 열고 서울로 넓혔다 — 다른 도시로 넓히는 것은 별도 결정이다", () => {
    expect([...REQUIRED_SALES_CITIES]).toEqual(["goyang", "paju", "seoul"]);
  });

  it("빈 칸을 기본값으로 채우지 않는다 — 네 칸이 다 차야 계산한다", () => {
    render(<RequiredSales rentMan={300} rentIsShared={false} />);
    expect(screen.getByRole("status").textContent).toContain("기본값은 만들지 않아요");
    expect([...document.querySelectorAll("input")].map((el) => el.value)).toEqual(["", "", "", ""]);
    type(/판매 1건당 평균 금액/, "10000");
    type(/재료비·수수료/, "40");
    type(/월 기타 고정비/, "500");
    expect(result()).toBeNull();
  });

  it("BEP 월매출 = (월세 + 기타 고정비) ÷ (1 − 변동비율) 로 하루 필요 판매량을 낸다", () => {
    render(<RequiredSales rentMan={300} rentIsShared={false} />);
    fill("10000", "40", "500", "26");
    // (300 + 500) ÷ 0.6 = 1,333.3만원 → 1,333.3만 ÷ 10,000원 ÷ 26일 = 51.3 → 52건
    expect(result()!.textContent).toContain("1,333만원");
    expect(result()!.textContent).toContain("52건");
  });

  it("같은 숫자로 층마다 답이 갈린다 — 보고서의 예(656-103 1층 220만원 · 3층 78만원)", () => {
    render(<RequiredSales rentMan={220} rentIsShared={false} others={[{ label: "3F", rentMan: 78 }]} />);
    fireEvent.click(screen.getByRole("button", { name: "예시 숫자 넣기" }));
    expect(result()!.textContent).toBe("하루에 팔아야 하는 양48건한 달 본전 매출800만원");
    expect(screen.getByText(/같은 건물 3F/).closest("p")!.textContent).toBe("같은 건물 3F(월 78만원)이라면 하루 35건이에요.");
    // 건물주에게 들은 월세가 있으면 추정 대신 그 값으로 본다. 다른 층은 그대로 추정이다
    fireEvent.change(screen.getByLabelText("건물주에게 들은 월세(만원)"), { target: { value: "300" } });
    expect(result()!.textContent).toContain("55건");
    expect(screen.getByText(/같은 건물 3F/).closest("p")!.textContent).toContain("35건");
    fireEvent.click(screen.getByRole("button", { name: "비우기" }));
    expect(result()).toBeNull();
  });

  it("재료비 비율이 100% 이상이면 계산하지 않고 범위를 알린다 · 소수점은 그대로 받는다", () => {
    render(<RequiredSales rentMan={300} rentIsShared={false} />);
    fill("10000", "100", "0", "26");
    expect(result()).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("100% 미만");
    type(/재료비·수수료/, "35.5.1");
    expect(field(/재료비·수수료/).value).toBe("35.5");
    expect(result()!.textContent).toContain("465만원");                 // 300 ÷ 0.645
  });

  it("공유 임대 통계는 공유임을 밝히고, 판매될 양이 아니라고 적는다", () => {
    render(<RequiredSales rentMan={300} rentIsShared />);
    expect(screen.getByText(/인접 상권의 임대 통계를 함께 쓴 추정/)).toBeTruthy();
    expect(screen.getByText(/실제로 팔릴 양이 아니에요/)).toBeTruthy();
  });

  it("적은 숫자는 다른 자리에서도 이어 쓰고 어디에도 보내거나 저장하지 않는다 — 채운 것과 이어 간 것만 한 번씩 센다", () => {
    const api = installFetchStub([]);
    const { unmount } = render(<RequiredSales rentMan={300} rentIsShared={false} />);
    keptWithCosts();                                                   // 채우기 전에 저장한 것은 세지 않는다
    fill("6,500", "35", "300", "26");
    type(/판매 1건당 평균 금액/, "7,000");
    unmount();
    render(<RequiredSales rentMan={78} rentIsShared={false} />);
    expect(field(/판매 1건당 평균 금액/).value).toBe("7,000");
    keptWithCosts(); keptWithCosts();
    expect(api.calls.map((c) => c.body)).toEqual([{ step: "need-filled" }, { step: "need-kept" }]);
    expect(JSON.stringify({ ...window.localStorage, ...window.sessionStorage })).not.toContain("7,000");
  });

  it("예시 숫자는 채운 것으로 세지 않는다", () => {
    const api = installFetchStub([]);
    render(<RequiredSales rentMan={300} rentIsShared={false} />);
    fireEvent.click(screen.getByRole("button", { name: "예시 숫자 넣기" }));
    keptWithCosts();
    expect(api.calls).toEqual([]);
  });
});
