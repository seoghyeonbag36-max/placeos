import { describe, expect, it } from "vitest";
import { clockText, floorName, floorText, vacantText } from "./stageText";

describe("무대에 적는 글", () => {
  it("시각을 오전 · 오후로 읽는다", () => {
    expect([6, 12, 15.25, 20].map(clockText)).toEqual(["오전 6시", "오후 12시", "오후 3시 15분", "오후 8시"]);
  });
  it("층 이름과 상태", () => {
    expect([floorName(-1), floorName(3)]).toEqual(["지하 1층", "3층"]);
    expect(floorText(2, "vacant_probable")).toBe("2층, 빈 층 추정");
  });
  it("빈 층 요약 — 확정이 하나도 없으면 (추정)을 붙이고, 넷이 넘으면 층수로 줄인다", () => {
    const u = (floor: number, certainty: "confirmed" | "probable" = "confirmed") => ({ floor, certainty });
    expect(vacantText([u(3), u(1), u(1, "probable")])).toBe("1층, 3층 비어 있음");
    expect(vacantText([u(-1, "probable")])).toBe("지하 1층 비어 있음(추정)");
    expect(vacantText([1, 2, 3, 4, 5].map((lv) => u(lv)))).toBe("5개 층 비어 있음");
  });
});
