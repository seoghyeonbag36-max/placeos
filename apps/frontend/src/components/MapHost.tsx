import { MapHostCtx, typesText } from "./mapHostContext";
import type { NaverMap, NaverMaps } from "@/lib/naverTypes";
/**
 * MapHost — 앱 전체가 공유하는 **단 하나의** 네이버 지도.
 *
 * ## 왜 올렸나 (2026-09-05, 설계서 §10-1)
 *
 * 그전까지 지도는 `MapShell`(Page 탭) 안에서 태어나고 죽었다. 탭을 옮기면 컴포넌트가
 * 언마운트되면서 지도도 같이 사라지고, 돌아오면 새로 만들어졌다. SDK 재초기화 비용도
 * 비용이지만 더 큰 손실은 **사용자가 맞춰 둔 카메라(중심·줌)** 다 — 거점을 찾아 확대해
 * 놓고 잠깐 다른 탭을 보고 오면 서울 전역으로 되돌아가 있었다.
 *
 * 이제 지도는 여기서 한 번 태어나 앱이 닫힐 때까지 산다. 탭은 그 위에 뜨는
 * **오버레이 세트만 갈아끼운다**(`children`).
 *
 * ## 지도 뷰가 아닐 때
 *
 * 언마운트하지 않고 `visibility: hidden` 으로 숨긴다. `display: none` 은 컨테이너
 * 크기를 0 으로 만들어, 다시 보일 때 지도가 접힌 채로 남는다(SDK 에 resize 를 따로
 * 알려야 한다). `visibility` 는 레이아웃을 그대로 두므로 그 문제가 없다.
 *
 * ## 캔버스 사이징
 *
 * `inset:0` 만으로 크기를 잡지 말 것 — SDK 가 초기화하면서 컨테이너의 position 을
 * relative 로 덮어써서 inset 이 오프셋으로 해석되고 높이가 0 으로 접힌다
 * (2026-08-01 실측). `width/height:100%` 를 같이 준다.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

import { endTiming, startTiming } from "@/lib/clientTiming";
import { watchInit } from "@/lib/mapInit";
import { loadNaverMaps, describeNaverMapError } from "@/lib/naverMap";
import { MapLayoutCtx, type MapLayout, type MapSlotName } from "./mapLayoutContext";
import "./MapHost.css";

const SLOT_NAMES: MapSlotName[] = ["head", "left", "right"];

/** 휴대폰 하단 시트의 높이 셋(2026-11-30 · 화면설계서 6판): 접힘(진행 줄만) · 반(기본) · 전체. 높이는 MapHost.css 가 정한다 */
export type SheetHeight = "peek" | "half" | "full";
const SHEETS: SheetHeight[] = ["peek", "half", "full"];
const SHEET_LABEL: Record<SheetHeight, string> = { peek: "접힘", half: "반", full: "전체" };

/** 패널의 지금 모양 — 셸(App)이 받아 도크의 탭 자리를 맞춘다. 접으면 도크만 남고, 휴대폰에서는 탭이 시트 위 끝에 붙어 다닌다(2026-12-24) */
export interface StageShape { collapsed: boolean; sheet: SheetHeight }

/** 시트 손잡이 — 누르면 접힘 → 반 → 전체 순으로 돌고, 위로 끌면 한 칸 높이고 아래로 끌면 한 칸 낮춘다. ↑ ↓ 키로도 바꾼다. 휴대폰(≤768px)에서만 보인다.
 *  희망서(Proposal) 패널도 같은 손잡이를 쓴다(App.tsx) */
export function SheetGrab({ sheet, onChange }: { sheet: SheetHeight; onChange: (next: SheetHeight) => void }) {
  const startY = useRef<number | null>(null);
  const dragged = useRef(false);
  const shift = (dir: 1 | -1) => onChange(SHEETS[Math.max(0, Math.min(SHEETS.length - 1, SHEETS.indexOf(sheet) + dir))]);
  return <button type="button" className="mh-grab" aria-label={`시트 높이 바꾸기 · 지금 ${SHEET_LABEL[sheet]}`}
    onPointerDown={(e: ReactPointerEvent<HTMLButtonElement>) => { startY.current = e.clientY; dragged.current = false; }}
    onPointerUp={(e: ReactPointerEvent<HTMLButtonElement>) => {
      const y0 = startY.current; startY.current = null;
      if (y0 == null) return;
      const dy = e.clientY - y0;
      if (Math.abs(dy) >= 32) { dragged.current = true; shift(dy < 0 ? 1 : -1); }
    }}
    onPointerCancel={() => { startY.current = null; }}
    onClick={() => { if (dragged.current) { dragged.current = false; return; } onChange(SHEETS[(SHEETS.indexOf(sheet) + 1) % SHEETS.length]); }}
    onKeyDown={(e: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (e.key === "ArrowUp") { e.preventDefault(); shift(1); } else if (e.key === "ArrowDown") { e.preventDefault(); shift(-1); }
    }}><i aria-hidden /></button>;
}

/** 지도 캔버스 크기가 바뀌었다고 SDK 에 알린다 — 칸 배치에서는 지도가 가운데 칸이라 창 크기·접기마다 크기가 바뀐다.
 *  SDK 판마다 이름이 달라 있는 것을 쓴다(autoResize → setSize → refresh). 없으면 아무것도 하지 않는다. */
function resizeMap(map: NaverMap, el: HTMLElement): void {
  const m = map as NaverMap & { autoResize?: () => void; setSize?: (size: unknown) => void };
  if (typeof m.autoResize === "function") { m.autoResize(); return; }
  const Size = (window.naver?.maps as unknown as { Size?: new (w: number, h: number) => unknown } | undefined)?.Size;
  if (typeof m.setSize === "function" && Size) { m.setSize(new Size(el.clientWidth, el.clientHeight)); return; }
  if (typeof m.refresh === "function") m.refresh();
}

/** 가로수길 코어 옆 — 거점 목록이 오기 전 초기 중심(poc-building-vacancy.md §0.5). 고른 상권으로 옮길 때까지 가려 둔다(watchPlaced).
 *  ⚠ 어느 상권의 중심(가로수길은 37.5205)과도 똑같으면 안 된다 — 같은 자리로 옮기면 SDK 가 알리지 않아 옮긴 줄 모른다. */
const GAROSU = { lat: 37.5207, lng: 127.023 };

/**
 * 앱을 열면 지도가 서는 줌. **거점 하나가 화면에 들어오는 축척**이다.
 *
 * ⚠ 이 값은 혼자 쓰이지 않는다. `MapShell` 의 `PIN_MAX_ZOOM` 이 "이 줌 이하면 공실
 *   점, 초과면 건물 폴리곤"을 가르는데, 둘이 따로 적혀 있어 **기본 화면이 어느 쪽에
 *   떨어지는지 아무도 안 보고 있었다.** 2026-09-12 까지 기본 16 > 경계 15 라
 *   기본 화면은 늘 폴리곤이었고, 840동이 4색으로 전부 칠해져 "어디가 비었나"가
 *   색에 묻혔다(2026-09-06 디자이너 피드백 「공실을 red-dot 혹은 핀으로」가 지적한 화면).
 *
 *   지켜야 하는 관계: **PIN_MAX_ZOOM ≥ DEFAULT_ZOOM** — 기본 화면은 점 모드여야 한다.
 *   `MapShell.test.tsx` 가 이 부등식을 직접 센다. 여기를 고치면 거기가 먼저 운다.
 */
export const DEFAULT_ZOOM = 16;

/** 카메라가 이만큼(ms) 멈추면 자리를 잡은 것으로 본다 · 끝내 옮기지 않으면(상권 자료를 못 받음) 이만큼 뒤에 그냥 보인다 —
 *  느린 휴대폰에서는 상권 자료가 지도보다 10초쯤 늦다 */
const REST_MS = 120, SHOW_ANYWAY_MS = 15_000;

/** 지도는 강남에서 태어나 고른 상권으로 두 번 옮겨 간다(중심 → 상권 범위). 보이는 채로 옮기면 엉뚱한 동네가 먼저 보이고
 *  지도 조각이 통째로 밀린다 — 처음 자리를 잡을 때까지만 가려 둔다(2026-12-27).
 *  ⚠ 지도를 만든 그 자리에서 듣는다 — Proposal 은 지도가 생긴 커밋에서 바로 옮겨, 이펙트에서 듣기 시작하면 이미 지나갔다. */
function watchPlaced(map: NaverMap, maps: NaverMaps, show: () => void): () => void {
  let timer = window.setTimeout(show, SHOW_ANYWAY_MS);
  const moved = maps.Event.addListener(map, "center_changed", () => { window.clearTimeout(timer); timer = window.setTimeout(show, REST_MS); });
  return () => { window.clearTimeout(timer); maps.Event.removeListener(moved); };
}

export default function MapHost({ active, bare = false, idle = false, children, onShape }: {
  active: boolean;
  /** 왼쪽 패널 없이 무대만 쓴다 — Proposal 은 제 패널(.steppage)을 따로 갖는다(2026-12-25) */
  bare?: boolean;
  /** 아직 지도를 보지 않는다 — SDK 를 받지 않는다. Proposal 을 3D 로만 보는 사람은 지도를 받을 일이 없다 */
  idle?: boolean;
  children: ReactNode;
  onShape?: (shape: StageShape) => void;
}) {
  const elRef = useRef<HTMLDivElement>(null);
  // ⚠ 지도 인스턴스를 **두 곳**에 둔다. 하나로 줄이지 말 것.
  //   mapRef  — 동기 중복생성 가드. StrictMode 는 이펙트를 두 번 부르는데,
  //             state 는 비동기로 갱신되므로 가드로 쓰면 지도가 두 개 생긴다.
  //   map     — 렌더가 읽는 값. ref 를 렌더에서 읽으면(종전 코드) 컨텍스트가
  //             ref 변화에 반응하지 않는다. setReady 가 뒤따라서 우연히
  //             맞았을 뿐이다(react-hooks/refs 가 이걸 잡았다).
  const mapRef = useRef<NaverMap | null>(null);
  const [map, setMap] = useState<NaverMap | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settled, setSettled] = useState(false);
  // 지도를 **한 번이라도** 보았는가. 한 번 켜지면 다시 꺼지지 않는다.
  const seen = active && !idle;
  const [everActive, setEverActive] = useState(seen);
  if (seen && !everActive) setEverActive(true);

  // ── 칸 배치(2026-11-08) ── 머리 · 왼쪽 · 오른쪽 칸 요소를 세운 뒤에야 오버레이(트랙 화면)를 그린다.
  //   먼저 그리면 MapSlot 이 첫 렌더에는 제자리에, 다음 렌더에는 칸으로 옮겨 그려 트랙 화면이 한 번 새로 마운트된다.
  const headRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState<Record<MapSlotName, HTMLElement> | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [sheet, setSheet] = useState<SheetHeight>("half");
  const raiseSheet = useCallback(() => setSheet((s) => (s === "peek" ? "half" : s)), []);
  // 셸의 탭과 이 패널이 같은 프레임에 움직이게 그리기 전에 알린다
  useLayoutEffect(() => { onShape?.({ collapsed, sheet }); }, [onShape, collapsed, sheet]);
  // 칸마다 그려진 것이 있는가 — 빈 칸은 그리드에서 걷어 지도가 그 폭을 쓴다(Posting 처럼 왼쪽이 없는 화면 · 화면을 받는 중)
  const [filled, setFilled] = useState<Record<MapSlotName, boolean>>({ head: false, left: false, right: false });
  useLayoutEffect(() => {
    const els = { head: headRef.current, left: leftRef.current, right: rightRef.current };
    if (!els.head || !els.left || !els.right) return;
    setSlots({ head: els.head, left: els.left, right: els.right });
    const sync = () => setFilled((prev) => {
      const next = { head: els.head!.childElementCount > 0, left: els.left!.childElementCount > 0, right: els.right!.childElementCount > 0 };
      return SLOT_NAMES.every((k) => prev[k] === next[k]) ? prev : next;
    });
    sync();
    if (typeof MutationObserver === "undefined") return;
    const mo = new MutationObserver(sync);
    for (const k of SLOT_NAMES) mo.observe(els[k]!, { childList: true });
    return () => mo.disconnect();
  }, []);
  const layout = useMemo<MapLayout | null>(() => (slots ? { slots, setCollapsed, raiseSheet } : null), [slots, raiseSheet]);

  // 지도 칸 크기가 바뀌면(창 크기 · 접기 · 칸이 차고 빔) SDK 에 알린다 — 그대로 두면 지도가 옛 크기로 잘리거나 빈다.
  const frameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = frameRef.current;
    if (!map || !frame || typeof ResizeObserver === "undefined") return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { if (elRef.current) resizeMap(map, elRef.current); });
    });
    ro.observe(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [map]);

  // 지도 1회 초기화.
  //
  // 앱이 뜨자마자 만들지 않는다 — 지도 SDK 는 무거운데, 지도를 보지 않는 사용자(Plan · Proposal 의 3D)는
  // 그 비용을 낼 이유가 없다(종전 lazy(MapShell) 이 지키던 성질이다).
  // 대신 한 번 만들면 앱이 닫힐 때까지 그대로 둔다 — 그게 이 컴포넌트의 존재 이유다.
  useEffect(() => {
    if (!everActive || mapRef.current) return;
    let alive = true, unwatch = () => {}, unplace = () => {};
    // KPI② 계측 — "지도 탭을 연 시점"부터 잰다. 여기가 사용자가 기다리기 시작하는
    // 지점이고, SDK 내려받기까지 포함해야 체감 시간이 된다(→ lib/clientTiming.ts).
    startTiming("map_ready");
    loadNaverMaps()
      .then(() => {
        if (!alive || !elRef.current || mapRef.current) return;
        const naver = window.naver;
        if (!naver?.maps) throw new Error("네이버 지도 SDK가 비어 있습니다");
        mapRef.current = new naver.maps.Map(elRef.current, {
          center: new naver.maps.LatLng(GAROSU.lat, GAROSU.lng),
          zoom: DEFAULT_ZOOM, scaleControl: false, mapDataControl: false,
        });
        unwatch = watchInit(mapRef.current, naver.maps);
        unplace = watchPlaced(mapRef.current, naver.maps, () => setSettled(true));
        elRef.current.tabIndex = -1;   // SDK 가 만들면서 0 으로 되돌린다 — 탭 순서에서 빼는 뜻(아래 캔버스)을 지킨다
        setMap(mapRef.current);
        setReady(true);
        endTiming("map_ready");
      })
      .catch((e) => alive && setError(describeNaverMapError(e)));
    return () => { alive = false; unwatch(); unplace(); };
  }, [everActive]);

  // 글자를 치는 칸에 들어가면 시트를 다 올린다. 칸의 내용은 portal 이라 React 이벤트로는 여기까지 오지 않아 DOM 이벤트를 듣는다
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panelRef.current;
    const on = (e: FocusEvent) => { if (e.target && typesText(e.target)) setSheet("full"); };
    el?.addEventListener("focusin", on);
    return () => el?.removeEventListener("focusin", on);
  }, []);

  // ref-theme(2026-12-21 사용자 결정): 지도 위 화면(Platform · Page, 2026-12-25 부터 Proposal 의 무대도)의 칩 · 패널 · 버튼만 참고 시안 토큰을 받는다.
  // 도크(로고 · 탭)는 이 안에 없어 그대로다. 지도 캔버스 · 공실 색(--source-* · 공실 축)은 그 토큰을 건드리지 않는다.
  const cls = ["maphost", "ref-theme", active ? "" : "is-hidden", collapsed && !bare ? "is-collapsed" : "", `is-sheet-${sheet}`,
    ...SLOT_NAMES.map((k) => (filled[k] ? "" : `mh-no-${k}`))].filter(Boolean).join(" ");
  return (
    <MapHostCtx.Provider value={{ map, ready, error }}>
      <MapLayoutCtx.Provider value={layout}>
      <div className={cls} aria-hidden={!active}>
        {/* 칸 — 2026-12-24 부터 어느 폭에서나 왼쪽 패널 하나에 차례로 쌓인다(휴대폰은 하단 시트 · MapHost.css). 오른쪽은 전부 무대다.
            트랙 화면이 MapSlot 으로 채운다. React 는 이 세 div 에 자식을 그리지 않는다 — 안은 portal 몫이다. */}
        <div className="mh-panel" ref={panelRef} hidden={bare}>
          <SheetGrab sheet={sheet} onChange={setSheet} />
          <div ref={headRef} className="mh-head" />
          <div ref={leftRef} className="mh-left" />
          <div ref={rightRef} className="mh-right" />
        </div>
        <div ref={frameRef} className="map-frame">
        {/* 지도 캔버스는 탭 순서에서 뺀다 — 키보드 사용자가 지도에 갇히지 않게 */}
        <div ref={elRef} className={settled ? "map-canvas" : "map-canvas is-settling"} tabIndex={-1} />
        {everActive && !settled && !error && <p className="map-wait">지도를 불러오는 중이에요</p>}

        {/* 2026-10-05: 첫 줄은 **사용자에게** 말한다. 종전에는 "NCP 콘솔에 origin 을 등록하라"가
            전부라 창업자는 할 수 있는 게 없었다. 지도 SDK 는 한도·과금·도메인 등록에 묶여 있어
            언제든 안 뜰 수 있다 — 패널의 목록·수치와 건물별 카카오맵 링크(BuildingViewer)는 그래도
            돈다는 것을 먼저 알리고, 원인은 운영자용으로 접어 둔다. */}
        {error && (
          <div className="map-note" role="status">
            <strong>지도를 불러오지 못했습니다</strong>
            <div>
              {bare ? "희망서는 그대로 쓸 수 있습니다." : "목록과 수치는 그대로 볼 수 있습니다. 건물을 고르면 그 자리를 카카오맵에서 열 수 있습니다."}
            </div>
            <details className="map-note-cause">
              <summary>원인(운영자용)</summary>
              <div>{error}</div>
              <div>
                NCP 콘솔 &gt; Maps &gt; Application 의 Web 서비스 URL 에{" "}
                <code>{window.location.origin}</code> 을 등록해야 합니다.
              </div>
            </details>
          </div>
        )}

        {/* 오버레이 — 지도 뷰일 때만 그린다. 지도 자체는 그대로 살아 있다.
            2026-11-08 부터 오버레이 층은 지도 칸(.map-frame) 안이고, 2026-12-24 부터 그 칸이 패널 오른쪽 전부(무대)다 — 지도 위 UI
            (지도 · 3D 전환 · 레이어 · 범례 · 펴기 버튼)가 무대 위에 선다. 패널로 옮길 내용은 각 화면이 MapSlot 으로 꺼내 간다. */}
        {active && slots && <div className="map-overlays">{children}</div>}
        </div>
      </div>
      </MapLayoutCtx.Provider>
    </MapHostCtx.Provider>
  );
}
