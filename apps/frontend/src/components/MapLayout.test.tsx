/**
 * 지도 탐색의 칸 배치(2026-11-08 「지도를 가운데, 기능을 양옆에」) — MapHost 가 세운 칸(머리 · 왼쪽 · 오른쪽)에
 * 트랙 화면이 MapSlot 으로 꽂히는가. 화면 배치(그리드 폭)는 CSS 라 jsdom 이 못 본다 — 그건 실화면 검사 몫이다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import MapHost from "@/components/MapHost";
import MapSlot from "@/components/MapSlot";
import TrackMapFrame from "@/components/TrackMapFrame";
import ConsolePages from "@/components/ConsolePages";
import { useMapHost } from "@/components/mapHostContext";
import { useMapLayout } from "@/components/mapLayoutContext";
import { installNaverStub, removeNaverStub, type NaverStub } from "@/test/naverStub";

const sdk = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/lib/naverMap", () => ({ loadNaverMaps: sdk.load, describeNaverMapError: String }));

let naver: NaverStub;
beforeEach(() => { naver = installNaverStub(); sdk.load.mockReset().mockResolvedValue(undefined); });
afterEach(() => { cleanup(); removeNaverStub(); vi.useRealTimers(); });

const host = () => document.querySelector<HTMLElement>(".maphost")!;
const slot = (name: string) => document.querySelector<HTMLElement>(`.maphost .mh-${name}`)!;

describe("MapSlot — 지도 셸 밖에서는 제자리", () => {
  it("칸이 없으면 감싸는 상자 없이 그 자리에 그린다(단독 화면의 DOM 은 예전 그대로)", () => {
    const view = render(<div data-testid="here"><MapSlot name="left" className="x"><p>목록</p></MapSlot></div>);
    const here = view.getByTestId("here");
    expect(here.firstElementChild?.tagName).toBe("P");
    expect(document.querySelector(".mh-slot")).toBeNull();
  });
});

describe("지도 캔버스", () => {
  it("SDK 가 탭 순서에 넣어도 다시 뺀다 — 3D 뒤에 깔린 지도로 초점이 가지 않는다", async () => {
    const maps = window.naver!.maps as unknown as { Map: new (el: HTMLElement, opts: unknown) => object }, Stub = maps.Map;
    let made = false;
    maps.Map = class extends Stub { constructor(el: HTMLElement, opts: unknown) { super(el, opts); el.tabIndex = 0; made = true; } };
    render(<MapHost active><p>화면</p></MapHost>);
    await waitFor(() => expect(made).toBe(true));
    expect(document.querySelector<HTMLElement>(".map-canvas")!.tabIndex).toBe(-1);
  });

  it("처음 자리를 잡을 때까지 가려 둔다 — 강남에서 고른 상권으로 옮겨 가는 것을 보이지 않는다(2026-12-27)", async () => {
    render(<MapHost active><p>화면</p></MapHost>);
    await waitFor(() => expect(naver.maps).toHaveLength(1));
    const settling = () => document.querySelector(".map-canvas")!.classList.contains("is-settling");
    expect(settling()).toBe(true);
    expect(screen.getByText("지도를 불러오는 중이에요")).toBeTruthy();
    naver.emit(naver.map(), "center_changed");
    expect(settling()).toBe(true);                       // 멈춘 것을 보고 나서 보인다 — 곧 한 번 더 옮긴다
    await waitFor(() => expect(settling()).toBe(false));
    expect(screen.queryByText("지도를 불러오는 중이에요")).toBeNull();
  });

  it("상권 자료가 10초 늦어도 엉뚱한 동네를 먼저 보이지 않는다(느린 휴대폰 · 2026-12-27)", async () => {
    vi.useFakeTimers();
    render(<MapHost active><p>화면</p></MapHost>);
    await act(async () => {});
    const settling = () => document.querySelector(".map-canvas")!.classList.contains("is-settling");
    act(() => { vi.advanceTimersByTime(10_000); });
    expect([naver.maps.length, settling()]).toEqual([1, true]);
    act(() => { naver.emit(naver.map(), "center_changed"); vi.advanceTimersByTime(1000); });
    expect(settling()).toBe(false);
  });

  it("지도가 생긴 그 순간에 옮기는 화면(Proposal)도 옮긴 것을 안다", async () => {
    vi.useFakeTimers();
    const Mover = () => { const { map, ready } = useMapHost(); useEffect(() => { if (ready) naver.emit(map, "center_changed"); }, [map, ready]); return null; };
    render(<MapHost active><Mover /></MapHost>);
    await act(async () => {});
    act(() => { vi.advanceTimersByTime(1000); });
    expect(document.querySelector(".map-canvas")!.classList.contains("is-settling")).toBe(false);
  });

  it("어느 상권의 중심도 아닌 자리에서 태어난다 — 같은 자리로 옮기면 SDK 가 알리지 않는다(가로수길)", async () => {
    render(<MapHost active><p>화면</p></MapHost>);
    await waitFor(() => expect(naver.maps).toHaveLength(1));
    const at = (naver.map() as unknown as { options: { center: { lat(): number; lng(): number } } }).options.center;
    expect([at.lat(), at.lng()]).not.toEqual([37.5205, 127.023]);
  });
});

describe("Proposal — 왼쪽 패널 없이 무대만 쓴다(2026-12-25)", () => {
  it("3D 로만 보는 동안에는 지도를 받지 않고, 한 번 본 지도는 그대로 둔다", async () => {
    const ui = (idle: boolean) => <MapHost active bare idle={idle}><p>무대</p></MapHost>, r = render(ui(true));
    await screen.findByText("무대");
    expect(sdk.load).not.toHaveBeenCalled();
    expect(screen.queryByText("지도를 불러오는 중이에요")).toBeNull();      // 받지 않는 지도를 받는 중이라 하지 않는다
    r.rerender(ui(false));
    await waitFor(() => expect(naver.maps).toHaveLength(1));
    r.rerender(ui(true)); r.rerender(ui(false));
    expect(sdk.load).toHaveBeenCalledTimes(1);
    expect(naver.maps).toHaveLength(1);
  });

  it("패널을 걷고, Platform 을 접어 둔 채 넘어와도 접힌 배치를 이어받지 않는다. 돌아가면 패널이 다시 선다", async () => {
    const panel = <TrackMapFrame track="platform" label="상권 정체성"><p>상권 요약</p></TrackMapFrame>;
    const r = render(<MapHost active>{panel}</MapHost>);
    fireEvent.click(await screen.findByRole("button", { name: "상권 정체성 접기" }));
    const side = () => document.querySelector<HTMLElement>(".mh-panel")!;
    expect([host().classList.contains("is-collapsed"), side().hidden]).toEqual([true, false]);
    r.rerender(<MapHost active bare><p>무대</p></MapHost>);
    expect([host().classList.contains("is-collapsed"), side().hidden]).toEqual([false, true]);
    r.rerender(<MapHost active>{panel}</MapHost>);
    expect([host().classList.contains("is-collapsed"), side().hidden]).toEqual([false, false]);
  });

  it("지도를 못 받으면 그 화면에서 할 수 있는 일을 말한다", async () => {
    sdk.load.mockRejectedValue(new Error("등록되지 않은 주소"));
    const r = render(<MapHost active><p>화면</p></MapHost>);
    expect((await screen.findByRole("status")).textContent).toContain("목록과 수치는 그대로 볼 수 있습니다");
    r.rerender(<MapHost active bare><p>화면</p></MapHost>);
    expect(screen.getByRole("status").textContent).toContain("희망서는 그대로 쓸 수 있습니다");
    expect(screen.getByRole("status").textContent).not.toContain("목록과 수치");
  });
});

describe("F-20 지도 탐색 칸 배치 — 머리 · 왼쪽 · 지도 · 오른쪽", () => {
  it("TrackMapFrame 은 머리를 머리 칸에, 패널을 오른쪽 칸에 꽂고, 콘솔의 고르기 덩어리는 왼쪽 칸에 선다", async () => {
    render(<MapHost active>
      <TrackMapFrame track="posting" label="입점 계산" header={<header className="explore-step-header"><h1>어떤 조건으로 시작할까요?</h1></header>}>
        <MapSlot name="left" track="posting"><form aria-label="비용 조건" /></MapSlot>
        <p>계산 결과</p>
      </TrackMapFrame>
    </MapHost>);
    const aside = await screen.findByRole("complementary", { name: "입점 계산" });
    expect(slot("right").contains(aside)).toBe(true);
    expect(slot("head").contains(screen.getByRole("heading", { name: "어떤 조건으로 시작할까요?" }))).toBe(true);
    expect(slot("left").contains(screen.getByRole("form", { name: "비용 조건" }))).toBe(true);
    // 칸 안 덩어리도 트랙 색 토큰을 쓴다(data-track)
    expect(slot("left").querySelector(".mh-slot")!.getAttribute("data-track")).toBe("posting");
    // 지도는 가운데 칸 하나 — 패널은 지도 칸(.map-frame) 밖이다
    expect(document.querySelector(".map-frame")!.contains(aside)).toBe(false);
    // 칸이 찼는지는 MutationObserver 가 알려 다음 렌더에서 붙는다 — 바로 보면 느린 기계에서 한 박자 이르다(2026-12-24 CI)
    await waitFor(() => expect(host().className).not.toMatch(/mh-no-(left|right|head)/));
  });

  it("접기는 좌우 칸을 함께 걷고(is-collapsed) 지도 위 펴기 버튼으로 돌아온다", async () => {
    render(<MapHost active>
      <TrackMapFrame track="platform" label="상권 정체성"><p>상권 요약</p></TrackMapFrame>
    </MapHost>);
    await screen.findByRole("complementary", { name: "상권 정체성" });
    expect(host().classList.contains("is-collapsed")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "상권 정체성 접기" }));
    expect(host().classList.contains("is-collapsed")).toBe(true);
    const reopen = screen.getByRole("button", { name: "☰ 상권 정체성" });
    expect(document.querySelector(".map-frame")!.contains(reopen)).toBe(true);
    fireEvent.click(reopen);
    expect(host().classList.contains("is-collapsed")).toBe(false);
  });

  it("왼쪽 칸에 그릴 것이 없는 화면은 mh-no-left 로 알려 지도가 그 폭을 쓴다", async () => {
    render(<MapHost active>
      <TrackMapFrame track="posting" label="입점 계산"><p>계산 결과</p></TrackMapFrame>
    </MapHost>);
    await screen.findByRole("complementary", { name: "입점 계산" });
    await waitFor(() => expect(host().classList.contains("mh-no-right")).toBe(false));
    expect(host().classList.contains("mh-no-left")).toBe(true);
  });

  it("ConsolePages 의 navSlot 은 쪽 목록을 왼쪽 칸의 세로 메뉴(이름 + 한 줄 설명)로 세운다 — 버튼 이름은 쪽 이름 그대로다", async () => {
    render(<MapHost active>
      <TrackMapFrame track="program" label="오프라인 캠페인">
        <ConsolePages label="Program 기능" navSlot="left" navTrack="program" pages={[
          { id: "a", label: "네트워킹", description: "누구와 함께하나", content: <p>네트워킹 본문</p> },
          { id: "b", label: "오프라인 마케팅 솔루션", description: "어떻게 알리나", content: <p>마케팅 본문</p> },
        ]} />
      </TrackMapFrame>
    </MapHost>);
    const nav = await screen.findByRole("navigation", { name: "Program 기능" });
    expect(slot("left").contains(nav)).toBe(true);
    expect(nav.classList.contains("is-side")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "오프라인 마케팅 솔루션" }));
    expect(screen.getByText("마케팅 본문")).toBeTruthy();
    expect(slot("right").contains(screen.getByText("마케팅 본문"))).toBe(true);
  });
});

describe("휴대폰 하단 시트의 높이 셋(2026-11-30 · 화면설계서 6판) — 접힘 · 반 · 전체", () => {
  // 실제 높이(dvh · px)는 CSS 라 jsdom 이 못 본다 — 여기서는 상태(클래스)와 조작을 본다. 화면 높이는 실화면 검사 몫이다.
  const grab = () => screen.getByRole("button", { name: /시트 높이 바꾸기/ });
  const sheet = () => [...host().classList].find((c) => c.startsWith("is-sheet-"));
  const renderHost = () => render(<MapHost active><TrackMapFrame track="platform" label="상권 정체성"><p>상권 요약</p></TrackMapFrame></MapHost>);
  // jsdom 에는 PointerEvent 가 없어 clientY 가 사라진다 — 끌기 테스트가 좌표를 받게 MouseEvent 로 대신한다
  beforeEach(() => { Object.defineProperty(window, "PointerEvent", { configurable: true, writable: true, value: class extends MouseEvent {} }); });

  it("기본은 반이고, 손잡이를 누르면 접힘 → 반 → 전체 순으로 돈다 — 지금 높이를 이름으로 말한다", async () => {
    renderHost();
    await screen.findByRole("complementary", { name: "상권 정체성" });
    expect(sheet()).toBe("is-sheet-half");
    expect(grab().getAttribute("aria-label")).toBe("시트 높이 바꾸기 · 지금 반");
    fireEvent.click(grab());
    expect(sheet()).toBe("is-sheet-full");
    expect(grab().getAttribute("aria-label")).toBe("시트 높이 바꾸기 · 지금 전체");
    fireEvent.click(grab());
    expect(sheet()).toBe("is-sheet-peek");
    expect(grab().getAttribute("aria-label")).toBe("시트 높이 바꾸기 · 지금 접힘");
    fireEvent.click(grab());
    expect(sheet()).toBe("is-sheet-half");
  });

  it("↑ ↓ 키로 한 칸씩 바꾸고 끝에서는 멈춘다", async () => {
    renderHost();
    await screen.findByRole("complementary", { name: "상권 정체성" });
    fireEvent.keyDown(grab(), { key: "ArrowUp" });
    expect(sheet()).toBe("is-sheet-full");
    fireEvent.keyDown(grab(), { key: "ArrowUp" });
    expect(sheet()).toBe("is-sheet-full");
    fireEvent.keyDown(grab(), { key: "ArrowDown" });
    fireEvent.keyDown(grab(), { key: "ArrowDown" });
    expect(sheet()).toBe("is-sheet-peek");
    fireEvent.keyDown(grab(), { key: "ArrowDown" });
    expect(sheet()).toBe("is-sheet-peek");
  });

  it("위로 끌면 한 칸 높이고 아래로 끌면 한 칸 낮춘다 — 끌고 난 뒤의 click 은 한 번 더 돌리지 않는다", async () => {
    renderHost();
    await screen.findByRole("complementary", { name: "상권 정체성" });
    fireEvent.pointerDown(grab(), { clientY: 400 });
    fireEvent.pointerUp(grab(), { clientY: 300 });      // 위로 100px
    fireEvent.click(grab());                            // 끌기가 끝난 뒤 브라우저가 내는 click
    expect(sheet()).toBe("is-sheet-full");
    fireEvent.pointerDown(grab(), { clientY: 300 });
    fireEvent.pointerUp(grab(), { clientY: 420 });      // 아래로 120px
    fireEvent.click(grab());
    expect(sheet()).toBe("is-sheet-half");
    // 짧게 움직인 것은 끌기가 아니라 누르기다
    fireEvent.pointerDown(grab(), { clientY: 300 });
    fireEvent.pointerUp(grab(), { clientY: 310 });
    fireEvent.click(grab());
    expect(sheet()).toBe("is-sheet-full");
  });

  it("raiseSheet 는 접힌 시트만 반으로 올린다 — 이미 반 · 전체면 그대로(핀을 눌렀을 때 쓴다)", async () => {
    function Pin() { const layout = useMapLayout(); return <button type="button" onClick={() => layout?.raiseSheet()}>핀</button>; }
    render(<MapHost active><TrackMapFrame track="platform" label="상권 정체성"><Pin /></TrackMapFrame></MapHost>);
    await screen.findByRole("complementary", { name: "상권 정체성" });
    fireEvent.click(grab()); fireEvent.click(grab());   // 전체 → 접힘
    expect(sheet()).toBe("is-sheet-peek");
    fireEvent.click(screen.getByRole("button", { name: "핀" }));
    expect(sheet()).toBe("is-sheet-half");
    fireEvent.click(grab());                            // 전체
    fireEvent.click(screen.getByRole("button", { name: "핀" }));
    expect(sheet()).toBe("is-sheet-full");
  });
});
