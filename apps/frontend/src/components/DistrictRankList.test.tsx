/** 입력은 모두 합성 테스트 픽스처이며 실제 상권 관측값이 아니다. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { district } from "@/test/fixtures";
import DistrictRankList, { rankItem, type RankItem } from "./DistrictRankList";

const items: RankItem[] = Array.from({ length: 8 }, (_, i) => ({ id: `d${i}`, name: `상권 ${i}`, sub: "시험구", rank: String(i + 1), order: i + 1,
  vacant: i === 7 ? null : (i * 37) % 100, rent: 30 - i, rentShared: i === 0 }));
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
    fireEvent.click(screen.getByRole("button", { name: "빈 호실" }));
    expect(screen.getByRole("columnheader", { name: "빈 호실" }).getAttribute("aria-sort")).toBe("descending");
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
    expect(screen.queryByRole("button", { name: "맞는 순서" })).toBeNull();
  });

  it("빈 호실은 실측 집계만 적는다 — 합성이거나 대표값을 내린 상권은 비운다", () => {
    const at = (over: Parameters<typeof district>[1]) => rankItem("a", district("a", over), undefined);
    expect(at({ vacancy_source: "gold", vacant_units: 42 }).vacant).toBe(42);
    expect(at({ vacancy_source: "synthetic", vacant_units: 42 }).vacant).toBeNull();
    expect(at({ vacancy_source: "gold", vacancy_withheld: true, vacant_units: 42 }).vacant).toBeNull();
    expect(at({ gu: "시험구", type: "" })).toMatchObject({ sub: "시험구", rank: null, rent: null });
  });
});
