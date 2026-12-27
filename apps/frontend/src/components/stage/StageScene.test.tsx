/** 상권 3D 위에서 빈 층을 짚고 누르기 — 장면은 모의고 좌표만 돌려준다(그림은 실제 화면 확인이 본다) */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { EngineEvents } from "@/components/scene/engine";
import type { FloorVacancyUnit } from "@/lib/api";
import { toLatLng } from "@/lib/sceneGeo";
import { sceneFixture } from "@/test/sceneFixture";
import StageScene from "./StageScene";

const m = vi.hoisted(() => ({ borrow: vi.fn() }));
vi.mock("@/components/scene/session", () => ({ borrowScene: m.borrow }));

const unit = (building: string, floor: number, n: string) => ({ id: `vu-${building}-${floor}`, building_id: building, n, floor, floor_label: `${floor}층`, certainty: "confirmed" }) as FloorVacancyUnit;
const units = [unit("b1", 1, "보배빌딩"), unit("b1", 2, "보배빌딩"), unit("b2", 3, "나래빌딩")];
/** 화면 좌표 = (동 × 10, 500 − 북 × 10) */
const fake = () => ({
  view: "city", mode: "out", lv: 1, apart: 0, day: 0, hour: 0, scale: 0.7, cur: { az: 200, el: 44 }, hero: null, building: null,
  district: null as unknown, city: { roads: [], roof: (m: { k: number }) => [13.2, 6.6][m.k] ?? 20 }, canvas: document.createElement("canvas"),
  project: (x: number, y: number) => ({ x: x * 10, y: 500 - y * 10, ok: true }), north: () => 0, step: () => 4,
  setHub(d: unknown) { this.district = d; }, setTime(d: number, h: number) { this.day = d; this.hour = h; },
  inset: vi.fn(), setPlain: vi.fn(), marks: vi.fn(), toCity: vi.fn(), rename: vi.fn(), closeIn: vi.fn(),
});
type Fake = ReturnType<typeof fake>;

function open(over: Partial<Fake> = {}, list = units) {
  const engine = Object.assign(fake(), over), onPick = vi.fn();
  let events: EngineEvents = {};
  m.borrow.mockImplementation((o: { events: EngineEvents; onGain: (e: Fake) => void }) => { events = o.events; o.onGain(engine); return () => {}; });
  const r = render(<StageScene track="platform" file={sceneFixture()} units={list} districtName="시험" twin={null} floor={null} onPick={onPick} onFail={() => {}} />);
  act(() => events.frame!());
  /** 딱지가 화면에서 차지하는 자리를 정해 준다(jsdom 은 재지 못한다) */
  const flags = () => [...r.container.querySelectorAll<HTMLElement>(".sl-flag")];
  const lay = () => flags().forEach((n, i) => { n.getBoundingClientRect = () => ({ left: 100 + i * 100, right: 130 + i * 100, top: 200, bottom: 220 }) as DOMRect; });
  const tip = r.container.querySelector<HTMLElement>(".stage-tip")!;
  return { engine, onPick, flags, lay, tip, events: () => events, container: r.container };
}

beforeEach(() => { vi.clearAllMocks(); });

describe("목록에서 가리킨 건물", () => {
  const file = sceneFixture();
  const [lat, lng] = toLatLng(file.o, 6, 15);
  const place = { id: "b1", name: "보배빌딩", note: "압구정로 1", lat, lng };
  function scene(pointed: typeof place | null) {
    const engine = fake();
    let events: EngineEvents = {};
    m.borrow.mockImplementation((o: { events: EngineEvents; onGain: (e: Fake) => void }) => { events = o.events; o.onGain(engine); return () => {}; });
    const view = (p: typeof place | null) => <StageScene track="page" file={file} units={units} districtName="시험" twin={null} floor={null} onFail={() => {}} pointed={p} />;
    const r = render(view(pointed));
    act(() => events.frame!());
    return { ...r, engine, again: (p: typeof place | null) => r.rerender(view(p)), frame: () => act(() => events.frame!()), pin: () => r.container.querySelector<HTMLElement>(".stage-pin") };
  }

  it("가리키면 그 건물 지붕 위에 이름표를 세우고, 떼면 걷는다 — 카메라는 그대로다", () => {
    const { pin, again, engine } = scene(null);
    expect(pin()).toBeNull();
    again(place);
    expect(pin()!.textContent).toBe("보배빌딩압구정로 1");
    // 화면 좌표 = (동 × 10, 500 − 북 × 10). 장면이 멈춰 있어 frame 이 오지 않아도 자리를 잡는다
    expect(pin()!.style.transform).toBe("translate(60.0px, 350.0px)");
    expect(pin()!.hidden).toBe(false);
    expect(engine.closeIn).not.toHaveBeenCalled();
    again(null);
    expect(pin()).toBeNull();
  });

  it("3D 모형이 서기 전에는 자리를 모르므로 숨겨 둔다", () => {
    m.borrow.mockImplementation(() => () => {});
    const r = render(<StageScene track="page" file={file} units={units} districtName="시험" twin={null} floor={null} onFail={() => {}} pointed={place} />);
    expect(r.container.querySelector<HTMLElement>(".stage-pin")!.hidden).toBe(true);
  });

  it("화면 밖이면 가장자리에서 그쪽을 가리킨다", () => {
    const { pin, frame, container } = scene(place);
    const host = container.querySelector<HTMLElement>(".stage-gl")!;
    Object.defineProperty(host, "clientWidth", { value: 40 });
    Object.defineProperty(host, "clientHeight", { value: 800 });
    frame();
    expect(pin()!.classList.contains("is-off")).toBe(true);
    expect(pin()!.style.transform).toBe("translate(24.0px, 350.0px)");
    expect(pin()!.style.getPropertyValue("--turn")).toBe("0deg");
  });
});

describe("상권 3D 의 빈 층 딱지", () => {
  it("멀리서는 묶음 숫자다. 가리키면 빈 층과 건물 수를 알리고, 누르면 그 둘레로 다가간다", () => {
    const { engine, events, flags, lay, tip, onPick } = open();
    expect(flags().map((n) => n.textContent)).toEqual(["3"]);
    lay();
    act(() => events().hover!(null, 110, 210));
    expect(tip.hidden).toBe(false);
    expect(tip.textContent).toBe("빈 층 3곳건물 2동, 누르면 가까이 봐요");
    expect(engine.canvas.style.cursor).toBe("pointer");
    expect(events().tap!(110, 210)).toBe(true);
    // 두 건물(동 6m · 17m)의 한가운데로, 건물마다 층이 적히는 배율까지
    const [x, y, px] = engine.closeIn.mock.calls[0];
    expect([x, y]).toEqual([11.5, 15]);
    expect(px).toBeGreaterThan(2.4);
    expect(tip.hidden).toBe(true);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("다가가면 건물마다 층이다. 누르면 그 건물을 고른다", () => {
    const { events, flags, lay, tip, onPick, engine } = open({ scale: 4 });
    expect(flags().map((n) => n.textContent)).toEqual(["1·2층", "3층"]);
    lay();
    act(() => events().hover!(null, 210, 210));
    expect(tip.textContent).toBe("나래빌딩3층 비어 있음");
    expect(events().tap!(210, 210)).toBe(true);
    expect(onPick).toHaveBeenCalledWith("b2");
    expect(engine.closeIn).not.toHaveBeenCalled();
  });

  it("딱지가 없는 자리는 건물에게 넘긴다 — 빈 층이 있는 건물, 조사한 상가, 빈 땅", () => {
    const { events, lay, tip } = open();
    lay();
    expect(events().tap!(400, 400)).toBe(false);
    act(() => events().hover!({ k: 0, lv: null } as never, 400, 400));
    expect(tip.textContent).toBe("보배빌딩1층, 2층 비어 있음");
    act(() => events().hover!(null, 400, 400));
    expect(tip.hidden).toBe(true);
  });

  it("확대하다 한 단계를 넘으면 숫자를 다시 묶고, 그 안에서는 그대로 둔다", () => {
    const { engine, events, flags } = open();
    const [before] = flags();
    engine.scale = 0.72;
    act(() => events().frame!());
    expect(flags()[0]).toBe(before);
    engine.scale = 3;
    act(() => events().frame!());
    expect(flags().map((n) => n.textContent)).toEqual(["1·2층", "3층"]);
  });
});

describe("건물 모양 자료가 없는 점", () => {
  /** 원점(37.52, 127.02)에서 동으로 60m — 화면의 (600, 500) */
  const loose = [...units, { ...unit("none", 2, "모양없는빌딩"), lat: 37.52, lng: 127.02 + 60 / (111_320 * Math.cos((37.52 * Math.PI) / 180)) }];
  it("숫자에 더해지고, 점을 가리키면 이름과 층을 알리고, 누르면 그 건물을 고른다", () => {
    const { events, flags, lay, tip, onPick, engine } = open({}, loose);
    expect(flags().reduce((s, n) => s + Number(n.textContent), 0)).toBe(loose.length);
    lay();
    act(() => events().hover!(null, 602, 497));
    expect(tip.textContent).toBe("모양없는빌딩2층 비어 있음");
    expect(engine.canvas.style.cursor).toBe("pointer");
    expect(events().tap!(602, 497)).toBe(true);
    expect(onPick).toHaveBeenCalledWith("none");
    expect(events().tap!(640, 497)).toBe(false);
  });
  it("그런 건물이 있는 상권에서만 풀이를 적는다", () => {
    const keys = (r: ReturnType<typeof open>) => r.container.querySelector(".stage-legend")!.textContent;
    expect(keys(open())).not.toContain("모양 자료가 없는 건물");
    const r = open({}, loose);
    expect(keys(r)).toContain("모양 자료가 없는 건물");
    expect(r.container.querySelector(".stage-source")!.textContent).toContain("동그란 점은 빈 층이 있는데 건물 모양 자료가 없는 곳이에요");
  });
});

describe("상권 3D 의 범례", () => {
  it("연두 건물 · 숫자 · 실측 범위까지 풀어 적고, 「자료와 그림」에도 같은 풀이가 있다", () => {
    const { container } = open();
    const names = ["빈 층", "빈 층 추정", "빈 층이 있는 건물", "그 둘레의 빈 층 수", "실측 범위"];
    const read = (sel: string) => [...container.querySelectorAll(`${sel} > span`)].map((n) => n.textContent!.replace(/^12/, ""));
    expect(read(".stage-legend")).toEqual(names);
    expect(read(".stage-keys")).toEqual(names);
    fireEvent.click(screen.getByRole("button", { name: "자료와 그림" }));
    const source = screen.getByRole("region", { name: "자료에 있는 것과 그린 것" });
    expect(within(source).getByText(/굵은 선 안쪽이 실측 범위/)).toBeTruthy();
    expect(within(source).getByText(/표현용 · 실측 아님/)).toBeTruthy();
  });
});
