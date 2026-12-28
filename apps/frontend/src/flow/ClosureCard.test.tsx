/** 같은 업종 폐업 이력(2026-12-24) — 사실만 적는다. 자료가 없는 것을 「폐업 없음」으로 바꾸지 않는다. 가게 이름 · 날짜는 합성이다. */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { BuildingClosures } from "@/lib/api";
import { installFetchStub, type Route } from "@/test/fetchStub";
import { ClosureCard, LotClosures } from "./ClosureCard";
import { FlowData, FlowDataContext } from "./data";

const row = (name: string, floors: number[], over: Partial<BuildingClosures["rows"][number]> = {}) =>
  ({ closed: "2025-03-01", opened: "2023-01-05", floors, business: "커피숍", name, ...over });
const body = (over: Partial<BuildingClosures> = {}): BuildingClosures =>
  ({ as_of: "2026-10-11", years: 10, kinds: ["카페·빵집"], rows: [row("가 커피", [2]), row("나 커피", []), row("다 커피", [1])], others: 12, ...over });

function show(route: Partial<Route>, item: string | null = "cafe-coffee") {
  const api = installFetchStub([{ match: /\/buildings\/B1\/closures\?/, ...route }]);
  render(<FlowDataContext.Provider value={new FlowData()}><ClosureCard buildingId="B1" floor={1} industry="cafe" item={item} /></FlowDataContext.Provider>);
  return api;
}
const lines = () => screen.getAllByRole("listitem").map((el) => el.textContent);

/** Page 2단계(2026-12-26) — 업종을 가리지 않고 이 지번에서 문을 닫은 기록 전부. 「이 건물에서 영업 중인 업종」과 나눠 적는다 */
describe("LotClosures", () => {
  const open = (route: Partial<Route>) => { const api = installFetchStub([{ match: /\/buildings\/B1\/closures/, ...route }]); render(<LotClosures buildingId="B1" />); return api; };

  it("기간 · 업태 · 층을 적고 모르는 것은 「기록 없음」이라고 한다 — 업종을 묻지 않고, 가게 이름은 적지 않는다", async () => {
    const api = open({ body: body({ kinds: ["카페·빵집", "음식점"], others: 0, rows: [row("가 커피", [-1, 3, 1, 2]), row("나 식당", [], { business: "" }), row("다 식당", [1, 4], { business: "한식" })] }) });
    expect(await screen.findByRole("heading", { name: "이 지번에서 문을 닫은 기록 3건" })).toBeTruthy();
    expect(lines()).toEqual(["2023.01~2025.03커피숍, 지하 1층, 1~3층", "2023.01~2025.03업태 기록 없음, 층 기록 없음", "2023.01~2025.03한식, 1층, 4층"]);
    expect(api.calls[0].url).toMatch(/\/buildings\/B1\/closures$/);
    expect(document.body.textContent).toMatch(/폐업이 실패라는 뜻은 아니에요/);
    expect(document.body.textContent).not.toMatch(/직전|가 커피|위험|추천|점수/);
  });

  it("다섯 건까지 먼저 보이고 나머지는 펴서 본다", async () => {
    open({ body: body({ rows: Array.from({ length: 7 }, (_, i) => row(`${i}`, [2])) }) });
    expect((await screen.findByText("나머지 2건 보기")).closest("details")!.querySelectorAll("li")).toHaveLength(2);
  });

  it.each([["닫은 가게가 없으면 기록이 없다고 한다", { body: body({ rows: [], others: 0 }) }, /^최근 10년 안에 문을 닫은 기록이 이 지번에는 없어요\. .*인허가/],
    ["지번 자료가 없으면 「폐업 없음」이라고 하지 않는다", { status: 404 }, "이 지번의 폐업 기록 자료가 없어요. 폐업이 없었다는 뜻은 아니에요."],
    ["못 받았으면 자료가 없다고 하지 않는다", { status: 500 }, /불러오지 못했어요/]])("%s", async (_, route, text) => {
    open(route);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "이 지번에서 문을 닫은 기록" })).toBeTruthy();
  });
});

describe("ClosureCard", () => {
  it("몇 곳이 닫았는지와 이 층 · 다른 층 · 층 모름을 나누고, 이 층의 가게를 먼저 놓는다", async () => {
    const api = show({ body: body() });
    expect(await screen.findByText("최근 10년 동안 이 지번에서 카페·빵집 3곳이 문을 닫았어요.")).toBeTruthy();
    expect(screen.getByText("이 층 1곳 · 다른 층 1곳 · 층 모름 1곳")).toBeTruthy();
    expect(lines()).toEqual(["다 커피 커피숍 2023.01 ~ 2025.03 · 1층 이 층", "가 커피 커피숍 2023.01 ~ 2025.03 · 2층", "나 커피 커피숍 2023.01 ~ 2025.03 · 층 모름"]);
    expect(screen.getByText("같은 지번에서 다른 업종은 12곳이 문을 닫았어요.")).toBeTruthy();
    expect(screen.getByText("지방행정 인허가정보 · 2026-10-11 기준")).toBeTruthy();
    const url = api.calls[0].url;
    expect(url).toContain("industry=cafe");
    expect(url).toContain("item=cafe-coffee");
  });

  it("판정하지 않는다 — 폐업이 실패가 아니라고 적고, 점수 · 위험 · 추천 같은 말을 쓰지 않는다", async () => {
    show({ body: body() });
    expect(await screen.findByText(/폐업이 실패라는 뜻은 아니에요. 닫은 이유는 자료에 없어요. 지번 단위 기록이라 같은 땅의 다른 건물일 수도 있어요/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/위험|피하|추천|점수|등급|생존/);
  });

  it("다섯 곳까지 먼저 보이고 나머지는 펴서 본다", async () => {
    show({ body: body({ rows: Array.from({ length: 7 }, (_, i) => row(`${i + 1}호 커피`, [2])) }) });
    await screen.findByText(/7곳이 문을 닫았어요/);
    expect(screen.getByText("나머지 2곳 보기").closest("details")!.querySelectorAll("li")).toHaveLength(2);
    expect(lines()).toHaveLength(7);
  });

  it("닫은 곳이 없는 것과 자료가 없는 것을 다르게 말한다", async () => {
    show({ body: body({ rows: [], others: 0 }) });
    expect(await screen.findByText("최근 10년 동안 이 지번에서 문을 닫은 카페·빵집 기록이 없어요.")).toBeTruthy();
    expect(screen.queryByText(/자료가 없어요/)).toBeNull();
  });

  it.each([["그 업종의 폐업 기록을 모으지 않았을 때", { body: body({ kinds: [], rows: [] }) }, "이 업종은 폐업 기록 자료가 없어요. 폐업이 없었다는 뜻은 아니에요."],
    ["이 지번의 자료가 없을 때", { status: 404 }, "이 지번의 폐업 기록 자료가 없어요. 폐업이 없었다는 뜻은 아니에요."]])("%s 「폐업 없음」이라고 하지 않는다", async (_, route, text) => {
    show(route);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByText(/기록이 없어요/)).toBeNull();
  });

  it("못 받았으면 자료가 없다고 하지 않고 다시 시도를 준다", async () => {
    let down = true;
    show({ status: () => (down ? 500 : 200), body: body() });
    const retry = await screen.findByRole("button", { name: "다시 시도" });
    down = false;
    fireEvent.click(retry);
    expect(await screen.findByText(/카페·빵집 3곳이 문을 닫았어요/)).toBeTruthy();
  });

  it("품목을 고르지 않았으면 업종으로만 묻는다", async () => {
    const api = show({ body: body() }, null);
    await screen.findByText(/3곳이 문을 닫았어요/);
    expect(api.calls[0].url).not.toContain("item=");
  });
});
