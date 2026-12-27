/** 입력은 모두 합성 테스트 픽스처이며 실제 상권 관측값이 아니다. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { district } from "@/test/fixtures";
import DistrictRankList, { rankItem, type RankItem } from "./DistrictRankList";

const items: RankItem[] = Array.from({ length: 8 }, (_, i) => ({ id: `d${i}`, name: `상권 ${i}`, sub: "시험구", rank: String(i + 1), order: i + 1,
  vacant: i === 7 ? null : { confirmed: (i * 37) % 100, probable: 1 }, rent: 30 - i, rentShared: i === 0 }));
const names = () => screen.getAllByRole("rowheader").map((r) => r.querySelector("b")!.textContent);
const list = (over: Partial<Parameters<typeof DistrictRankList>[0]> = {}) =>
  render(<DistrictRankList items={items} currentId="d6" caption="시험 순위" ranked more={<p>펼친 자리</p>} onPick={vi.fn()} {...over} />);

describe("상권 목록", () => {
  it("상위 5곳과 지금 보는 상권만 세우고, 그 상권을 펼친다", () => {
    list();
    expect(names()).toEqual(["상권 0", "상권 1", "상권 2", "상권 3", "상권 4", "상권 6"]);
    const row = screen.getByText("상권 6").closest("tr")!;
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(row.nextElementSibling!.textContent).toBe("펼친 자리");
    expect(within(row).queryByRole("button")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "8곳 모두 보기" }));
    expect(names()).toHaveLength(8);
    fireEvent.click(screen.getByRole("button", { name: "5곳만 보기" }));
    expect(names()).toHaveLength(6);
  });

  it("머리를 누르면 그 수로 다시 세운다. 값이 없는 곳은 뒤로 가고, 순위 숫자는 그대로다", () => {
    list({ currentId: "d0" });
    fireEvent.click(screen.getByRole("button", { name: "빈 층" }));
    expect(screen.getByRole("columnheader", { name: "빈 층" }).getAttribute("aria-sort")).toBe("descending");
    expect(names()).toEqual(["상권 5", "상권 2", "상권 4", "상권 1", "상권 6", "상권 0"]);
    expect(screen.getByText("상권 5").closest("tr")!.querySelector(".rl-rank")!.textContent).toBe("6");
    fireEvent.click(screen.getByRole("button", { name: "1층 평당 월세" }));
    expect(names().slice(0, 2)).toEqual(["상권 7", "상권 6"]);
    expect(within(screen.getByText("상권 7").closest("tr")!).getByText("미제공")).toBeTruthy();
  });

  it("누르면 그 상권으로 옮긴다. 지금 가게 상권은 늘 맨 위에 서고, 순위가 없는 목록에는 순위 칸이 없다", () => {
    const onPick = vi.fn();
    const { rerender } = list({ onPick, pinnedId: "d5" });
    expect(names()[0]).toBe("상권 5");
    fireEvent.click(screen.getByRole("button", { name: "상권 3 상권 보기" }));
    expect(onPick).toHaveBeenCalledWith("d3");
    rerender(<DistrictRankList items={items} currentId="d6" caption="상권 목록" ranked={false} onPick={onPick} />);
    expect(document.querySelector(".rl-rank")).toBeNull();
    expect(screen.queryByRole("button", { name: "모델 순서" })).toBeNull();
  });

  it("고른 상권을 맨 앞에 두고 합쳐서 다섯 줄이다. 번호는 제 순서 그대로고, 다른 수로 세워도 앞에 남는다", () => {
    list({ first: ["d6", "d2"], currentId: "d6", orderLabel: "닮은 순서" });
    expect(names()).toEqual(["상권 2", "상권 6", "상권 0", "상권 1", "상권 3"]);
    expect([...document.querySelectorAll(".rl-rank")].map((td) => td.textContent)).toEqual(["3", "7", "1", "2", "4"]);
    expect(screen.getByRole("button", { name: "닮은 순서" })).toBeTruthy();
    expect(screen.getByRole("table", { name: "시험 순위 · 고른 곳 먼저 5곳" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "1층 평당 월세" }));
    expect(names()).toEqual(["상권 6", "상권 2", "상권 7", "상권 5", "상권 4"]);
    fireEvent.click(screen.getByRole("button", { name: "8곳 모두 보기" }));
    expect(names()).toHaveLength(8);
    expect(names().slice(0, 2)).toEqual(["상권 6", "상권 2"]);
  });

  it("빈 자리는 층으로 센다. 호실 수를 대신 적지 않고, 층 자료가 없는 상권은 비운다", () => {
    const at = (over: Parameters<typeof district>[1]) => rankItem("a", district("a", over), undefined);
    expect(at({ vacant_floors: { confirmed: 107, probable: 18 }, vacant_units: 116 }).vacant).toEqual({ confirmed: 107, probable: 18 });
    // 공실률 대표값을 내린 상권도 층 수는 층 목록 · 상권 소개와 똑같이 보인다
    expect(at({ vacancy_withheld: true, vacancy_rate: null }).vacant).toEqual({ confirmed: 30, probable: 9 });
    expect(at({ vacant_floors: null }).vacant).toBeNull();
    expect(at({ vacant_floors: undefined }).vacant).toBeNull();
    expect(at({ gu: "시험구", type: "" })).toMatchObject({ sub: "시험구", rank: null, rent: null });
    list({ items: [{ ...items[0], vacant: { confirmed: 107, probable: 18 } }], currentId: "none" });
    expect(screen.getAllByRole("cell").map((c) => c.textContent)).toEqual(["1", "125확정 107", "30만원*"]);
  });
});
