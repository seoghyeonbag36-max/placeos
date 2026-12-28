import { describe, expect, it } from "vitest";
import type { FloorVacancyUnit } from "@/lib/api";
import type { VacancyMark } from "@/lib/vacancyMarks";
import { clockText, floorName, floorText, vacancyTip, vacantText, writeTip } from "./stageText";

describe("무대에 적는 글", () => {
  it("시각을 오전 · 오후로 읽는다", () => {
    expect([6, 12, 15.25, 20].map(clockText)).toEqual(["오전 6시", "오후 12시", "오후 3시 15분", "오후 8시"]);
  });
  it("층 이름과 상태", () => {
    expect([floorName(-1), floorName(3)]).toEqual(["지하 1층", "3층"]);
    expect(floorText(2, "vacant_probable")).toBe("2층, 빈 층 추정");
  });
  it("빈 층 요약 — 확정 층과 추정 층을 한 줄씩 나눠 적고, 넷이 넘으면 층수로 줄인다", () => {
    const u = (floor: number, certainty: "confirmed" | "probable" = "confirmed") => ({ floor, certainty });
    expect(vacantText([u(9), u(2, "probable"), u(3), u(1, "probable")])).toEqual(["3층, 9층 비어 있음", "1층, 2층 비어 있음(추정)"]);
    expect(vacantText([u(3), u(1), u(1, "probable")])).toEqual(["1층, 3층 비어 있음"]);   // 같은 층이 둘 다면 확정이다
    expect(vacantText([u(-1, "probable")])).toEqual(["지하 1층 비어 있음(추정)"]);
    expect(vacantText([1, 2, 3, 4, 5, 6].map((lv) => u(lv, lv > 5 ? "probable" : "confirmed")))).toEqual(["5개 층 비어 있음", "6층 비어 있음(추정)"]);
    expect(vacantText([])).toEqual([]);
  });
  it("빈 층을 가리킬 때 — 묶음은 빈 층과 건물 수, 건물 하나는 이름과 층. 추정이 섞이면 나눠 센다", () => {
    const mark = (k: number, levels: number[], guess: number[] = []) => ({ k, levels, guess }) as VacancyMark;
    const unit = { n: "보배빌딩", floor: 2, certainty: "confirmed" } as FloorVacancyUnit;
    expect(vacancyTip([mark(0, [1, 2]), mark(3, [4])], [unit])).toEqual(["빈 층 3곳", "건물 2동, 누르면 가까이 봐요"]);
    expect(vacancyTip([mark(0, [1, 2], [1]), mark(3, [4])], [unit])).toEqual(["빈 층 3곳", "확정 2곳, 추정 1곳", "건물 2동, 누르면 가까이 봐요"]);
    expect(vacancyTip([mark(0, [1], [1]), mark(3, [4], [4])], [unit])).toEqual(["빈 층 2곳", "모두 추정", "건물 2동, 누르면 가까이 봐요"]);
    expect(vacancyTip([mark(0, [2])], [unit])).toEqual(["보배빌딩", "2층 비어 있음"]);
    expect(vacancyTip([mark(0, [1, 2], [1])], [unit, { ...unit, floor: 1, certainty: "probable" }])).toEqual(["보배빌딩", "2층 비어 있음", "1층 비어 있음(추정)"]);
  });
  it("말풍선에는 글로만 넣는다 — 건물 이름은 대장에서 온 남의 글이다", () => {
    const tip = document.createElement("div");
    writeTip(tip, ["<img src=x>빌딩", "2층 비어 있음", "1층 비어 있음(추정)"]);
    expect(tip.querySelector("img")).toBeNull();
    expect([...tip.children].map((n) => [n.tagName, n.textContent])).toEqual([["B", "<img src=x>빌딩"], ["SPAN", "2층 비어 있음"], ["SPAN", "1층 비어 있음(추정)"]]);
  });
});
