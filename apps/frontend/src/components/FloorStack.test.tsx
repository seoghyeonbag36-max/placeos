/** 층 더미 · 층 표 — 빈 층은 받은 자료로만 칠하고, 묶어도 빈 층이 사라지지 않는다(2026-12-24) */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RentListing } from "@/lib/api";
import FloorTable, { MiniFloors } from "./FloorStack";
import { floorCode, floorRows, floorStates } from "./floorStates";

const unit = (floor: number, certainty: "confirmed" | "probable" = "confirmed", rent = 300): RentListing => ({
  id: `u${floor}`, building_id: "b1", name: "가", lat: 0, lng: 0, floor, floor_label: floor < 0 ? `B${-floor}` : `${floor}F`,
  certainty, area_py: 30, area_m2: 99, factor: 1, rent_per_pyeong: 10, monthly_rent: rent,
});
const table = (listings: RentListing[], over = {}) => {
  const onChoose = vi.fn(), onSave = vi.fn();
  render(<FloorTable name="가 빌딩" building={{ floors: 5 }} listings={listings} chosenId={null} looked={null} disabled={false}
    isSaved={() => false} saveFull={false} onChoose={onChoose} onSave={onSave} {...over} />);
  return { onChoose, onSave };
};

describe("층 상태", () => {
  it("빈 층은 층 매물로만 정하고, 규칙으로만 빈 층은 「판정 보류」다", () => {
    // 상가 1~4층 중 1 · 3층 영업 → 규칙은 2 · 4층을 빈 층으로 보지만 매물은 2층뿐이다
    expect(floorStates({ floors: 5, comFloors: [1, 2, 3, 4], occFloors: [1, 3] }, [unit(2)]))
      .toEqual(["occupied", "confirmed", "occupied", "uncertain", "noncom"]);
  });
  it("층수를 모르면 빈 층이 있는 층까지만 세우고, 아무 자료가 없으면 층을 지어내지 않는다", () => {
    expect(floorStates({}, [unit(3, "probable")])).toEqual(["unknown", "unknown", "probable"]);
    expect(floorStates({}, [])).toEqual([]);
  });
});

describe("목록 줄의 층 더미", () => {
  it("14층이 넘으면 이웃 층을 묶되 빈 층은 남긴다", () => {
    const states = floorStates({ floors: 40 }, [unit(27)]);
    const { container } = render(<MiniFloors code={floorCode(states)} />);
    expect(container.querySelector(".mf-v")!.getAttribute("d")!.match(/M/g)).toHaveLength(1);
    expect(container.querySelector(".mf-o")!.getAttribute("d")!.match(/M/g)).toHaveLength(13);
  });
  it("지하의 빈 층은 땅 선 아래에 그린다", () => {
    const { container } = render(<MiniFloors code=".v" below="v" />);
    expect(container.querySelector(".mf-g")).toBeTruthy();
    expect(container.querySelector(".mf-v")!.getAttribute("d")!.match(/M/g)).toHaveLength(2);
  });
  it("어느 층인지 모르는 빈 층은 층에 칠하지 않는다", () => {
    const { container } = render(<MiniFloors code="..." some="p" />);
    expect(container.querySelector(".minifl.is-some-p")).toBeTruthy();
    expect(container.querySelector(".mf-v")!.getAttribute("d")).toBe("");
    expect(container.querySelector(".mf-p")!.getAttribute("d")).toBe("");
  });
});

describe("층 표", () => {
  it("맨 위층부터 지하까지 세우고, 빈 층에만 고르기 · 금액 · 저장이 있다", () => {
    const { onChoose, onSave } = table([unit(2, "confirmed", 1358), unit(-1, "probable", 210)]);
    const rows = within(screen.getByRole("table", { name: "가 빌딩 층별 상태" })).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getByRole("rowheader").textContent)).toEqual(["5F", "4F", "3F", "2F", "1F", "B1"]);
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(within(rows[3]).getByText("1,358만원")).toBeTruthy();
    expect(within(rows[5]).getByText("빈 층 추정")).toBeTruthy();
    expect(rows[4].className).toContain("is-ground");
    fireEvent.click(rows[3]);
    expect(onChoose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "가 빌딩 B1 후보 저장" }));
    expect(onSave.mock.calls[0][0].floor).toBe(-1);
    expect(onChoose).toHaveBeenCalledTimes(1);   // 저장은 층 고르기가 아니다
  });
  it("높은 건물은 빈 층이 아닌 이웃 층을 한 줄로 묶고, 3D 에서 보는 층이 든 줄을 표시한다", () => {
    const rows = floorRows({ floors: 14, comFloors: [1, 2, 3], occFloors: [1, 2] }, [unit(6)], 10);
    expect(rows.map((r) => r.label)).toEqual(["7~14F", "6F", "1~5F"]);
    expect(rows[0].look).toBe(true);
    expect(rows[2].text).toBe("영업 중 2개 층, 판정 보류 1개 층, 상가 아님 2개 층");
  });
  it("한 층에 매물이 둘이면 둘 다 보인다", () => {
    expect(floorRows({ floors: 2 }, [unit(2), { ...unit(2, "probable"), id: "u2b" }], null).map((r) => r.key)).toEqual(["u2", "u2b", "f1"]);
  });
  it("샘플 자료에서는 고르기도 저장도 잠근다", () => {
    const { onChoose } = table([unit(1)], { disabled: true });
    fireEvent.click(screen.getAllByRole("row").slice(-1)[0]);
    expect(onChoose).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: /후보 저장/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
