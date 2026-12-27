import { describe, expect, it } from "vitest";
import { labelSides } from "./mapLabels";

const at = (x: number, y: number, name = "가나다") => ({ x, y, name });

describe("맞춤 상권 지도의 이름표 자리", () => {
  it("비어 있으면 오른쪽이고, 이웃 번호나 먼저 놓은 이름표에 걸리면 다른 쪽으로 비킨다", () => {
    expect(labelSides([at(0, 0), at(300, 0)])).toEqual(["right", "right"]);
    expect(labelSides([at(0, 0), at(30, 0)])).toEqual(["left", "right"]);
    // 둘째의 오른쪽은 비었지만, 셋째 자리에서는 둘째의 이름표가 왼쪽을 막는다
    expect(labelSides([at(0, 0), at(200, 0), at(275, 0)])[2]).toBe("right");
  });

  it("네 쪽이 모두 겹치면 가장 덜 가리는 쪽이다 — 이웃 상권의 번호를 통째로 덮지 않는다", () => {
    const [side] = labelSides([at(0, 0, "가"), at(26, 0), at(-26, 0), at(0, -25), at(0, 40)]);
    expect(side).toBe("bottom");
  });

  it("상권이 없으면 빈 목록이다", () => {
    expect(labelSides([])).toEqual([]);
  });
});
