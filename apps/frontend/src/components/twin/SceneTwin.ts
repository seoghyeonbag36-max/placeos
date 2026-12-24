/**
 * 「3D 트윈으로 보기」 창의 장면 — 무대와 같은 엔진(`components/scene/engine.ts`)으로 그린다(2026-12-24 사용자 요청 「이 퀄리티로 적용」).
 *
 * 창의 도구(보기 방식 · 표시 · 층 고르기 · 이미지 저장)는 종전 장면(`TwinScene.ts`)의 손잡이 `TwinSceneHandle` 로만 말한다 — 그래서 도구와
 * 단축키는 하나도 바뀌지 않는다. 그림 자료에 없는 건물이거나 엔진을 못 만드는 기기면 `openTwinScene` 이 종전 장면으로 그린다.
 *
 * | 창의 보기 | 엔진 |
 * |---|---|
 * | 외관 | `out` |
 * | 층 분리 | `apart` |
 * | 공실만 강조 | `out` + 자료만 보기(그린 것을 빼고 외곽선 · 높이 · 빈 층만) |
 * | 개략 배치(내부 3D) | `in` — 고른 층을 잘라 본다 |
 *
 * ⚠ 창 · 외벽 · 간판 · 옥상 설비 · 나무 · 차 · 사람 · 내부 배치는 표현용이다(실측 아님) → docs/decision-twin-mockup-parity-2026-12-04.md §3
 */
import { borrowScene, type Engine } from "@/components/scene/session";
import type { Mode } from "@/components/scene/engine";
import { SEASONS, clockText } from "@/components/stage/stageText";
import type { BuildingTwin } from "@/lib/api";
import type { SceneBuilding, SceneDistrict } from "@/lib/sceneGeo";
import { sceneQuality, sceneSupport } from "@/lib/sceneSupport";
import { adjacentLevel, isVacantStatus, ringArea, TWIN_STATUS, type Point, type ScreenRect } from "@/lib/twinGeometry";
import type { TwinMode, TwinQualityInfo, TwinSceneCallbacks, TwinSceneHandle, TwinSceneOptions } from "./TwinScene";
import { COMPACT_W, floorLabel, markDot, obstacleBoxes, planLabels, planNode, settleFloorTags, settlePlanTags,
  type FloorTag, type FloorTagAt, type LooseTag, type LooseTagAt } from "./twinLabels";
import { composeSnapshot } from "./twinSnapshot";

/** 이보다 높은 건물은 빈 층 · 고른 층에만 이름을 단다(이름이 기둥처럼 겹친다) */
const ALL_FLOORS_MAX = 24;
const ROAD_NAMES = { count: 5, reach: 90 };
const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export interface SceneTwinInput { twin: BuildingTwin; building: SceneBuilding; district: SceneDistrict }
export interface SceneTwinOptions extends TwinSceneOptions {
  /** 화면 도구가 위 · 아래에서 가리는 폭(px) — 처음 시점을 남은 자리 가운데로 잡는다 */
  cover?: () => [top: number, bottom: number];
}

/** 엔진이 와서 첫 장면을 세우면 손잡이를 준다. 엔진을 못 만들면 거절한다 — 부른 쪽이 종전 장면으로 넘어간다 */
export function createSceneTwin(host: HTMLElement, { twin, building, district }: SceneTwinInput, cb: TwinSceneCallbacks,
  opts: SceneTwinOptions, signal: AbortSignal): Promise<TwinSceneHandle> {
  let engine: Engine | null = null;
  let mode: TwinMode = "exterior", plan = false, chosen: number | null = null;
  let near = true, roadsOn = true, treesOn = true, labelsOn = true, unit = opts.unit ?? "m2";
  let obstacles: Element[] = [];
  const support = sceneSupport(), auto = sceneQuality(support);
  const quality: TwinQualityInfo = { mode: opts.quality ?? "auto", level: "standard", supportsHigh: true, reason: null };
  const levels = twin.floors.map((f) => f.lv);

  // ── 이름표 ────────────────────────────────────────────────────────────
  const layer = document.createElement("div");
  layer.className = "twin3d-labels";
  // 층 이름표는 누를 수 있어 휠을 가로챈다 — 그 위에서 굴려도 그림판으로 넘겨 확대한다
  layer.addEventListener("wheel", (e) => {
    e.preventDefault();
    engine?.canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: e.deltaY, cancelable: true }));
  }, { passive: false });
  const pin = (el: HTMLElement) => { Object.assign(el.style, { position: "absolute", left: "0", top: "0" }); layer.append(el); return el; };
  const floors = twin.floors.map((floor) => {
    const el = document.createElement("button"), text = document.createTextNode("");
    el.type = "button";
    el.className = "twin3d-label";
    el.tabIndex = -1;      // 키보드는 층 단추가 맡는다 — 탭 순서가 층 수만큼 늘지 않게
    el.hidden = true;
    el.append(text);
    markDot(el, TWIN_STATUS[floor.status].vac);
    el.addEventListener("click", (e) => { e.stopPropagation(); cb.onSelect(floor.lv); });
    pin(el);
    return { floor, text, vacant: isVacantStatus(floor.status), tag: { el, w: 0, h: 0 } as FloorTag };
  });
  interface Loose extends LooseTag { el: HTMLElement; at: Point; up: number; cy: number }
  const loose = (el: HTMLElement, at: Point, up: number, cy: number): Loose => ({ el: pin(el), at, up, cy, dx: 0, dy: 0 });
  let roads: Loose[] = [], rooms: Loose[] = [], roomsOf = "";

  const want = (): Mode => (plan && chosen !== null ? "in" : mode === "exploded" ? "apart" : "out");
  /** 주소 도로 쪽 앞면 — 도로를 찾은 건물만. 모르면 전면도 주 출입구도 적지 않는다 */
  const front = () => {
    const hero = engine?.hero, dir = building.front;
    if (!hero || !dir || !building.road) return null;
    const reach = Math.max(...hero.ring.map((p) => (p[0] - hero.mid[0]) * dir[0] + (p[1] - hero.mid[1]) * dir[1]));
    return { name: building.road, dir, edge: [hero.mid[0] + dir[0] * reach, hero.mid[1] + dir[1] * reach] as Point };
  };
  /** 건물 둘레 길 이름 — 이름마다 건물에서 가장 가까운 자리 하나, 주소 도로 먼저 */
  const nameRoads = () => {
    roads.forEach((r) => r.el.remove());
    roads = [];
    const hero = engine?.hero;
    if (!engine || !hero) return;
    const [mx, my] = hero.mid, best = new Map<string, { d: number; at: Point }>();
    for (const r of engine.city.roads) for (let i = 1; r.n && i < r.p.length; i++) {
      const [ax, ay] = r.p[i - 1], dx = r.p[i][0] - ax, dy = r.p[i][1] - ay;
      const t = Math.max(0, Math.min(1, ((mx - ax) * dx + (my - ay) * dy) / (dx * dx + dy * dy || 1)));
      const at: Point = [ax + dx * t, ay + dy * t], d = Math.hypot(at[0] - mx, at[1] - my);
      if (d < ROAD_NAMES.reach && d < (best.get(r.n)?.d ?? Infinity)) best.set(r.n, { d, at });
    }
    roads = [...best].sort((a, b) => Number(b[0] === building.road) - Number(a[0] === building.road) || a[1].d - b[1].d)
      .slice(0, ROAD_NAMES.count).map(([name, { at }]) => {
        const el = document.createElement("div"), address = name === building.road;
        el.className = `twin3d-road-label${address ? " is-address" : ""}`;
        el.textContent = address ? `${name} · 주소 도로` : name;
        return loose(el, at, 0.3, 0.5);
      });
  };
  /** 층 안의 글 — 고른 층이나 단위가 바뀔 때만 다시 만든다 */
  const nameRooms = () => {
    const hero = engine?.hero, floor = want() === "in" ? twin.floors.find((f) => f.lv === chosen) : undefined;
    const key = hero && floor ? `${floor.lv}|${unit}` : "";
    if (key === roomsOf) return;
    roomsOf = key;
    rooms.forEach((r) => r.el.remove());
    rooms = [];
    const lay = hero?.floors.find((f) => f.lv === floor?.lv)?.plan as ReturnType<typeof import("@/lib/twinGeometry").planLayout> | undefined;
    if (!engine || !hero || !floor || !lay) return;
    const face = front();
    // 엔진은 도로를 몰라도 앞면을 골라 문을 그린다 — 글로는 「주 출입구」라고 적지 않는다
    const known = face ? lay : { ...lay, entries: lay.entries.filter((e) => e.kind !== "main") };
    rooms = planLabels(floor, known, { unit, cut: engine.cutAt, plate: ringArea(hero.ring as Point[]), mid: hero.mid as unknown as Point, front: face })
      .map((l) => loose(planNode(l), l.at, l.up, l.cy));
  };

  /** 매 프레임 — 카메라를 따라 이름표를 옮긴다. 층 이름 → 층 안의 글 → 길 이름 차례로 자리를 잡고, 겹치면 뒤의 것이 비킨다 */
  const place = () => {
    const e = engine, hero = e?.hero, W = host.clientWidth, H = host.clientHeight;
    if (!e || !hero || !W || !H) return;
    const compact = W < COMPACT_W, split = e.mode === "apart", tall = floors.length > ALL_FLOORS_MAX, list: FloorTagAt[] = [];
    for (const f of floors) {
      const lv = f.floor.lv, body = hero.floors.find((q) => q.lv === lv), picked = lv === chosen;
      const shown = body && labelsOn && e.mode !== "in" && (picked || (mode === "vacant" ? f.vacant : f.vacant || (!tall && (split || lv > 0))));
      if (!shown) { f.tag.el.hidden = true; continue; }
      const text = floorLabel(f.floor, unit, split, compact);
      if (text !== f.text.data) {
        f.text.data = text;
        f.tag.w = 0;
        f.tag.el.setAttribute("aria-label", compact ? floorLabel(f.floor, unit, split, false) : text);
      }
      f.tag.el.classList.toggle("is-selected", picked);
      // 그 층의 가운데 높이에서 화면 오른쪽 끝에 보이는 모서리 옆에 단다
      const y = (split ? body.grp.position.y : body.y0) + (split ? e.cutAt : body.h) / 2;
      let right = -Infinity, left = Infinity, at = 0;
      for (const p of hero.ring) {
        const q = e.project(p[0], p[1], y);
        if (!q.ahead) continue;
        if (q.x > right) { right = q.x; at = q.y; }
        left = Math.min(left, q.x);
      }
      if (!Number.isFinite(right) || at < -12 || at > H + 12) { f.tag.el.hidden = true; continue; }
      list.push({ tag: f.tag, lv, right: right + 8, left: left - 8, y: at, rank: picked ? 3 : f.vacant ? 2 : 1 });
    }
    const boxes = list.length || rooms.length || roads.length ? obstacleBoxes(host, obstacles) : [];
    const taken: ScreenRect[] = settleFloorTags(list, boxes, W, H);
    const spot = (t: Loose, base: number) => {
      const p = e.project(t.at[0], t.at[1], base + t.up);
      t.el.style.display = p.ok ? "" : "none";
      if (p.ok) t.el.style.transform = `translate(-50%,${-t.cy * 100}%) translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
      return p;
    };
    const base = hero.floors.find((f) => f.lv === e.lv)?.y0 ?? 0;
    settlePlanTags(rooms.flatMap((t): LooseTagAt[] => {
      const p = spot(t, base);
      return p.ok ? [{ tag: t, el: t.el, x: p.x, y: p.y, cx: 0.5, cy: t.cy }] : [];
    }), taken, compact);
    // 길 이름은 바탕 정보라 비키지 않는다 — 건물 뒤에 있거나 앞의 것과 겹치면 숨긴다
    for (const t of roads) {
      const p = spot(t, 0);
      if (!p.ok) continue;
      if (!roadsOn || !e.sees(t.at[0], t.at[1], t.up)) { t.el.style.display = "none"; continue; }
      const w = t.el.offsetWidth, h = t.el.offsetHeight, r: ScreenRect = { l: p.x - w / 2, t: p.y - h / 2, r: p.x + w / 2, b: p.y + h / 2 };
      const off = taken.some((q) => r.l < q.r && r.r > q.l && r.t < q.b && r.b > q.t);
      t.el.style.visibility = off ? "hidden" : "";
      if (!off) taken.push(r);
    }
  };

  // ── 장면 ──────────────────────────────────────────────────────────────
  let shadow: string | null = null;
  /** 그 보기에서 가장 잘 보이는 시각의 해 — 무대와 같은 계산이다 */
  const light = () => {
    const e = engine;
    if (!e) return;
    const season = SEASONS.find((s) => s.day === e.day) ?? SEASONS[0], m = want();
    const hour = m === "out" ? e.bestHour(building, season.day) : e.floorHour(building, m === "in" ? e.lv : building.above, season.day);
    e.setTime(season.day, hour);
    const date = new Date(Date.UTC(2025, 0, season.day));
    shadow = `그림자: ${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 ${clockText(hour)} 해 위치(위경도·날짜로 계산 · 해 높이 ${Math.round(e.st.el)}°)`;
    cb.onShadow?.(shadow);
  };
  /** 창의 보기를 엔진에 맞춘다 — 같은 보기에서 층만 바뀌면 카메라는 그대로다 */
  const apply = () => {
    const e = engine;
    if (!e) return;
    const m = want(), was = e.mode, level = chosen ?? e.lv, bare = mode === "vacant" && m === "out";
    e.setPlain(bare);
    e.setMode(m, level, !still());
    e.marks(chosen !== null);
    if (was !== m || m === "in") light();
    nameRooms();
    place();
  };
  const tune = () => {
    if (!engine) return;
    if (quality.mode === "auto") {
      quality.level = support === "full" && quality.reason !== "slow" ? "high" : "standard";
      engine.quality(auto.dpr, auto.samples, true);
    } else {
      const high = quality.mode === "high";
      quality.level = quality.mode;
      engine.quality(high ? Math.min(window.devicePixelRatio || 1, 2) : 1, high ? 160 : 24, false);
    }
  };
  /** 처음 · 다른 자리가 쓰다 돌려준 뒤 — 엔진에 이 창의 장면을 통째로 다시 세운다 */
  const stage = (e: Engine) => {
    engine = e;
    e.canvas.setAttribute("aria-hidden", "true");     // 이름과 조작 안내는 감싼 자리(role=application)가 읽어 준다
    host.append(layer);                                // 그림판 위로
    e.inset(...(opts.cover?.() ?? [0, 0]));
    if (e.district?.file !== district.file) e.setHub(district, false);
    e.show(near, treesOn);
    e.roads(roadsOn);
    tune();
    e.open(building, chosen ?? 1, false);
    light();
    nameRoads();
    apply();
  };
  let reach = "";
  const release = { now: () => {} };

  const handle: TwinSceneHandle = {
    city: true,
    setMode(next) { if (next !== mode) { mode = next; apply(); } },
    setPlan(on) { if (on !== plan) { plan = on; apply(); } },
    setNeighbors(on) { near = on; engine?.show(near, treesOn); place(); },
    setTrees(on) { treesOn = on; engine?.show(near, treesOn); },
    setRoads(on) { roadsOn = on; engine?.roads(on); place(); },
    setLabels(on) { labelsOn = on; place(); },
    roadStats: { segments: district.file.rd.length, junctions: null, crosswalks: district.file.cx.length,
      names: new Set(district.file.rd.map((r) => r[0]).filter((i) => district.file.names[i])).size, whole: true },
    get trees() { return engine?.props?.count.trees ?? 0; },
    selectFloor(lv, focus = false) {
      if (lv !== chosen) { chosen = lv; apply(); }
      if (focus && lv !== null) engine?.near(lv);
    },
    resetView: () => engine?.home(),
    handleKey(key) {
      if (!engine) return false;
      if (key === "Home") engine.home();
      else if (key === "PageUp" || key === "PageDown") {
        const dir = key === "PageUp" ? 1 : -1, next = adjacentLevel(levels, chosen, dir);
        if (next === null) cb.onEdge?.(dir); else cb.onSelect(next);
      } else if (key === "ArrowLeft") engine.turn(-12);
      else if (key === "ArrowRight") engine.turn(12);
      else if (key === "ArrowUp") engine.turn(0, 6);
      else if (key === "ArrowDown") engine.turn(0, -6);
      else if (key === "+" || key === "=") engine.zoom(0.8);
      else if (key === "-" || key === "_") engine.zoom(1.25);
      else return false;
      return true;
    },
    zoomIn: () => engine?.zoom(0.72),
    zoomOut: () => engine?.zoom(1.38),
    setQuality(m) { quality.mode = m; quality.reason = null; tune(); cb.onQuality?.({ ...quality }); },
    quality: () => ({ ...quality }),
    setObstacles(els) {
      const next = els.filter((x): x is Element => !!x);
      if (next.length === obstacles.length && next.every((x, i) => x === obstacles[i])) return;
      obstacles = next;
      place();
    },
    setAreaUnit(u) { if (u !== unit) { unit = u; nameRooms(); place(); } },
    snapshot(o) {
      if (!engine) return null;
      engine.present();
      place();
      return composeSnapshot(host, engine.canvas, layer, o);
    },
    get shadowNote() { return shadow; },
    dispose() {
      const e = engine;
      engine = null;
      if (e) {
        // 아래 자리(무대)가 이어 쓴다 — 이 창에서만 바꾼 것을 되돌린다
        e.canvas.removeAttribute("aria-hidden");
        e.canvas.style.cursor = "";
        e.setPlain(false);
        e.show(true, true);
        e.roads(true);
        e.quality(auto.dpr, auto.samples, true);
      }
      release.now();
      layer.remove();
    },
  };

  return new Promise((resolve, reject) => {
    let ready = false;
    const stop = () => { handle.dispose(); reject(signal.reason); };
    if (signal.aborted) { reject(signal.reason); return; }
    signal.addEventListener("abort", stop, { once: true });
    release.now = borrowScene({
      host, keys: false,
      events: {
        frame: () => {
          if (!engine) return;
          cb.onAzimuth?.(engine.north());
          const r = engine.reach, key = `${r.near}${r.far}`;
          if (key !== reach) { reach = key; cb.onZoom?.({ atMin: r.near, atMax: r.far }); }
          place();
        },
        hover: (hit, x, y) => {
          const floor = hit && hit.k === building.k && hit.lv !== null ? twin.floors.find((f) => f.lv === hit.lv) : undefined;
          if (engine) engine.canvas.style.cursor = floor ? "pointer" : "grab";
          cb.onHover?.(floor ? { floor, x, y } : null);
        },
        pick: (hit, twice) => {
          if (hit.k !== building.k || hit.lv === null || !levels.includes(hit.lv)) return;
          cb.onSelect(hit.lv);
          if (twice) engine?.near(hit.lv, true);
        },
        slow: () => {
          if (quality.mode !== "auto" || quality.reason) return;
          Object.assign(quality, { level: "standard", reason: "slow" });
          cb.onQuality?.({ ...quality });
        },
      },
      onGain: (e) => {
        try { stage(e); } catch (err) { handle.dispose(); reject(err); return; }
        if (!ready) { ready = true; signal.removeEventListener("abort", stop); resolve(handle); }
      },
      onLose: () => { engine = null; },
      onFail: (why) => {
        engine = null;
        layer.remove();
        signal.removeEventListener("abort", stop);
        if (ready) cb.onContextLost?.();
        else reject(new Error(why));
      },
    });
  });
}
