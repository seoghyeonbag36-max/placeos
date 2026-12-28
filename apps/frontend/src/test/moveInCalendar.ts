import { fireEvent, screen } from "@testing-library/react";

/** 입주 희망일 달력에서 고른다 — `day` 를 안 주면 달만 정한다. 지난 날은 잠기므로 테스트는 `Date` 를 고정하고 쓴다 */
export function pickMoveIn(year: number, month: number, day?: number) {
  fireEvent.change(screen.getByRole("combobox", { name: "달력 연도" }), { target: { value: String(year) } });
  fireEvent.change(screen.getByRole("combobox", { name: "달력 월" }), { target: { value: String(month) } });
  fireEvent.click(screen.getByRole("button", { name: day ? `${year}년 ${month}월 ${day}일` : `${month}월까지만 정할게요 (며칠은 나중에)` }));
}
