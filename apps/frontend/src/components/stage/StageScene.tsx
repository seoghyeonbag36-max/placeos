/**
 * 무대의 3D — Platform 은 상권 전체, Page 는 고른 건물, Proposal 은 그 층의 실내(2026-12-24 사용자 승인 「예시 그대로」).
 *
 * 그림판은 앱에 하나뿐이고(scene/session) 화면을 옮겨도 같은 장면에서 카메라가 이어 간다. 이 컴포넌트는 「지금 무엇을 보고 있나」를
 * 장면에 맞추고(sync), 그 위에 범례 · 이름표 · 보는 방식 · 해 시각을 얹는다.
 *
 * ⚠ 창 · 외벽 · 간판 · 실내 · 나무 · 사람은 자료가 아니라 그림이다. 범례와 「자료와 그림」에 늘 「표현용 · 실측 아님」을 적는다
 *   → docs/decision-panel-tabs-stage-2026-12-24.md · docs/decision-twin-mockup-parity-2026-12-04.md
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flagStep, NAMES_FROM, type Flag } from "@/components/scene/flags";
import { cityLabels, dotAt, drawLabels, flagAt, placeLabels, sizeLabels, type SceneLabel } from "@/components/scene/labels";
import { borrowScene, type Engine } from "@/components/scene/session";
import type { Mode } from "@/components/scene/engine";
import type { BuildingTwin, FloorVacancyUnit } from "@/lib/api";
import { isEditableTarget } from "@/lib/keyboard";
import { firstFloor, sceneBuilding, sceneDistrict, sceneIndex, toLocal, unitsByBuilding, type SceneFile } from "@/lib/sceneGeo";
import type { VacancyMark } from "@/lib/vacancyMarks";
import { BELOW_UNDER, edgeSpot, type PointedPlace } from "./pointedPlace";
import { clockText, CREDIT, floorText, placeTip, SEASONS, vacancyTip, vacantText, writeTip } from "./stageText";

const MODES: { mode: Mode; label: string }[] = [
  { mode: "out", label: "겉모습" }, { mode: "apart", label: "층별" }, { mode: "in", label: "실내" }, { mode: "eye", label: "눈높이" },
];
/** 도시에서 건물로 내려가는 시간(engine.open) — 그 뒤에 층별 · 실내로 바꾼다 */
const LANDING_MS = 2350;
const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const phone = () => window.innerWidth <= 768;
/** 휴대폰에서 위쪽 단추 두 줄 · 아래 막대가 가리는 폭(px) — stage.css 의 자리와 같다. 상권 모형은 기울어 있어 모서리가 단추 사이 빈 곳으로 들어간다 */
const COVER = { top: 104, bottom: 68, city: { top: 84, bottom: 14 } };

export default function StageScene({ track, file, units, districtName, twin, name, floor, onPick, onFloor, onFail, pointed }: {
  track: "platform" | "page" | "proposal";
  file: SceneFile;
  units: readonly FloorVacancyUnit[];
  districtName: string;
  /** 고른 건물. null 이면 상권 전체를 본다 */
  twin: BuildingTwin | null;
  /** 이름표에 적을 이름. 없으면 건물 자료의 이름 */
  name?: string;
  /** 고른 층. null 이면 처음 보여 줄 층(빈 층 먼저) */
  floor: number | null;
  onPick?: (buildingId: string) => void;
  onFloor?: (lv: number) => void;
  onFail: (why: "create" | "lost") => void;
  /** 목록에서 가리킨 건물 — 누르기 전에 어디인지 표시만 세운다(카메라는 그대로) */
  pointed?: PointedPlace | null;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const needleRef = useRef<SVGGElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  // 이미 보고 있는 건물에는 이름표가 있다 — 그 위에 또 세우지 않는다
  const pin = pointed && pointed.id !== twin?.id ? pointed : null;
  const sourceButton = useRef<HTMLButtonElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const labels = useRef<SceneLabel[]>([]);
  /** 빈 층 딱지를 묶은 배율 단계 — 바뀌면 이름표를 다시 만든다 */
  const step = useRef("");
  const later = useRef(0);
  const sourceId = useId();

  const district = useMemo(() => sceneDistrict(file, units, districtName), [file, units, districtName]);
  const building = useMemo(() => (twin ? sceneBuilding(file, twin) : null), [file, twin]);
  const first = twin ? firstFloor(twin.floors) : null;
  const level = floor ?? first?.lv ?? 1;
  const status = twin?.floors.find((f) => f.lv === level)?.status;
  const vacant = status === "vacant_confirmed" || status === "vacant_probable";

  const [mode, setMode] = useState<Mode>(track === "proposal" ? "in" : "out");
  // 다른 건물을 고르면 겉모습부터 본다. 눈높이로 걷던 중이면 눈높이로 이어 간다
  const [modeOf, setModeOf] = useState(twin?.id ?? null);
  if (modeOf !== (twin?.id ?? null)) {
    setModeOf(twin?.id ?? null);
    if (track !== "proposal" && mode !== "eye") setMode("out");
  }
  const [season, setSeason] = useState(0);
  /** 사람이 고른 시각. null 이면 그 보기에서 가장 잘 보이는 시각을 쓴다 */
  const [hour, setHour] = useState<number | null>(null);
  const [autoHour, setAutoHour] = useState(15);
  const [sun, setSun] = useState<number[]>([]);
  const [plain, setPlain] = useState(false);
  const [source, setSource] = useState(false);
  const [sunOpen, setSunOpen] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const day = SEASONS[season].day, shownHour = hour ?? autoHour;

  /** 화면 상태를 장면에 맞춘다 — 이미 그 장면이면 아무것도 하지 않는다 */
  const sync = (animate: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;
    const move = animate && !still();
    window.clearTimeout(later.current);
    const cover = !phone() ? { top: 0, bottom: 0 } : building ? COVER : COVER.city;
    engine.inset(cover.top, cover.bottom);
    if (engine.district !== district) engine.setHub(district, move && !building);
    engine.setPlain(plain);
    engine.marks(!!building && (floor != null || vacant));
    if (!building) {
      if (engine.view !== "city") engine.toCity(move);
      const h = hour ?? 15;
      if (engine.day !== day || engine.hour !== h) engine.setTime(day, h);
      setAutoHour(15);
      setSun([]);
      relabel();
      return;
    }
    const best = mode === "in" || mode === "apart" ? engine.floorHour(building, mode === "in" ? level : building.above, day) : engine.bestHour(building, day);
    const h = hour ?? best;
    setAutoHour(best);
    if (engine.day !== day || engine.hour !== h) engine.setTime(day, h);
    if (engine.building !== building) {
      const far = engine.view === "city";
      engine.open(building, level, move);
      if (mode !== "out") {
        if (move) later.current = window.setTimeout(() => { engine.setMode(mode, level, true); relabel(); }, far ? LANDING_MS : 1350);
        else engine.setMode(mode, level, false);
      }
    } else if (engine.mode !== mode || engine.lv !== level) engine.setMode(mode, level, move);
    setSun(engine.sunHours(day, building).at);
    relabel();
  };
  const relabel = () => {
    const engine = engineRef.current, layer = labelsRef.current;
    if (!engine || !layer) return;
    step.current = building ? "" : flagStep(engine.scale, engine.cur.el).key;
    labels.current = !building ? cityLabels(engine, phone()) : [
      { kind: "building", title: name ?? twin?.name ?? "고른 건물", sub: status ? floorText(level, status) : "", vacant },
      ...(twin?.floors ?? []).map((f): SceneLabel => ({
        kind: "floor", lv: f.lv, text: f.lv < 0 ? `B${-f.lv}` : `${f.lv}F`, vacant: f.status === "vacant_confirmed" || f.status === "vacant_probable", chosen: f.lv === level,
      })),
      ...sizeLabels(engine),
    ];
    drawLabels(layer, labels.current);
    follow();
  };
  const follow = () => {
    const engine = engineRef.current;
    if (!engine?.city) return;
    if (!building && step.current !== flagStep(engine.scale, engine.cur.el).key) { relabel(); return; }
    const box = labelsRef.current;
    if (box) placeLabels(engine, box, labels.current, (phone() ? COVER.top : 66) + 68, box.clientHeight - COVER.bottom);
    if (needleRef.current) needleRef.current.style.transform = `rotate(${engine.north()}deg)`;
    placePin();
  };
  /** 가리킨 건물의 지붕 위에 표시를 둔다. 화면 밖이면 가장자리에서 그쪽을 가리킨다 */
  const placePin = () => {
    const engine = engineRef.current, el = pinRef.current, host = hostRef.current;
    if (!el || !host) return;
    el.hidden = !engine?.city || !pin;
    if (!engine?.city || !pin) return;
    const [east, north] = toLocal(file.o, pin.lat, pin.lng), k = sceneIndex(file, pin.id);
    // 그림 자료에 모양이 없는 건물은 땅 높이에 둔다
    const at = engine.project(east, north, k >= 0 ? engine.city.roof({ k } as VacancyMark) : 0);
    const w = host.clientWidth, h = host.clientHeight, behind = at.ahead === false;   // 카메라 뒤면 반대쪽이 나온다
    const edge = edgeSpot(behind ? w - at.x : at.x, behind ? h + 1 : at.y, w, h);
    const x = edge?.x ?? at.x, y = edge?.y ?? at.y;
    el.classList.toggle("is-off", !!edge);
    el.classList.toggle("is-below", y < BELOW_UNDER);
    el.style.setProperty("--turn", `${edge?.turn ?? 0}deg`);
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    // 이름표가 좌우로 잘리지 않게 안쪽으로 민다
    const half = ((el.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0) / 2;
    el.style.setProperty("--shift", w && half ? `${Math.min(Math.max(x, half + 8), Math.max(half + 8, w - half - 8)) - x}px` : "0px");
  };
  const vacantNames = useMemo(() => unitsByBuilding(units), [units]);
  /** 그 자리의 빈 층 딱지, 없으면 점(건물 모양 자료가 없는 곳). 상권을 볼 때만 있다 */
  const flag = (x: number, y: number): Pick<Flag, "near" | "marks"> | null => {
    const layer = labelsRef.current, engine = engineRef.current, slack = phone() ? 8 : 2;
    if (building || !layer || !engine?.city) return null;
    const on = flagAt(layer, labels.current, x, y, slack);
    if (on) return on;
    const dot = dotAt(engine, x, y, slack);
    return dot && { near: true, marks: [dot] };
  };
  const tip = (k: number, x: number, y: number) => {
    const box = tipRef.current, host = hostRef.current, on = k < 0 && !x && !y ? null : flag(x, y);
    if (!box || !host) return;
    box.hidden = !onPick || (!on && (k < 0 || k === building?.k));
    if (box.hidden) return;
    if (on && engineRef.current) engineRef.current.canvas.style.cursor = "pointer";
    const list = vacantNames.get(file.ids[k]);
    writeTip(box, on ? vacancyTip(on.marks, vacantNames.get(on.marks[0].id)) : list ? [list[0].n, ...vacantText(list)] : ["조사한 상가", "누르면 이 건물을 볼 수 있어요"]);
    placeTip(box, host, x, y);
  };
  /** 딱지를 눌렀다 — 숫자면 그 둘레로 다가가고, 건물의 층이면 그 건물을 고른다 */
  const tap = (x: number, y: number) => {
    const engine = engineRef.current, on = flag(x, y);
    if (!engine || !on) return false;
    if (tipRef.current) tipRef.current.hidden = true;
    if (on.near) onPick?.(on.marks[0].id);
    else {
      const xs = on.marks.map((m) => m.x), ys = on.marks.map((m) => m.y);
      engine.closeIn((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, Math.max(NAMES_FROM * 1.2, engine.scale * 1.7), !still());
    }
    return true;
  };

  // 엔진은 처음 한 번만 빌리고, 부를 때마다 지금 화면의 함수를 부른다
  const now = useRef({ sync, relabel, follow, tip, tap, onPick, onFloor, onFail, k: building?.k ?? -1 });
  useLayoutEffect(() => { now.current = { sync, relabel, follow, tip, tap, onPick, onFloor, onFail, k: building?.k ?? -1 }; });
  useEffect(() => {
    const host = hostRef.current!;
    let seen = false;
    const release = borrowScene({
      host,
      events: {
        frame: () => { now.current.follow(); if (!seen) { seen = true; setDrawn(true); } },
        hover: (hit, x, y) => now.current.tip(hit?.k ?? -1, x, y),
        tap: (x, y) => now.current.tap(x, y),
        pick: (hit) => {
          const { k, onPick: pick, onFloor: pickFloor } = now.current;
          if (hit.k === k) { if (hit.lv != null) pickFloor?.(hit.lv); return; }
          pick?.(file.ids[hit.k]);
        },
      },
      onGain: (engine) => { engineRef.current = engine; engine.canvas.setAttribute("aria-label", CANVAS_LABEL); now.current.sync(true); },
      onLose: () => { engineRef.current = null; window.clearTimeout(later.current); },
      onFail: (why) => { engineRef.current = null; now.current.onFail(why); },
    });
    return () => { window.clearTimeout(later.current); engineRef.current = null; release(); };
  }, [file]);
  useEffect(() => { now.current.sync(true); }, [district, building, level, mode, season, hour, plain, floor, vacant]);
  useEffect(() => { now.current.relabel(); }, [name]);
  // 장면이 멈춰 있으면 frame 이 오지 않는다 — 가리킨 건물이 바뀌면 바로 옮긴다
  useLayoutEffect(() => { now.current.follow(); }, [pin?.id, drawn]);
  // 상권 이름은 목록이 온 뒤에야 안다 — 모형을 다시 짓지 않고 받침에 새긴 이름만 고친다
  const engraved = useRef<string | null>(null);
  useEffect(() => {
    if (!drawn || engraved.current === districtName) return;
    engraved.current = districtName;
    engineRef.current?.rename(districtName);
  }, [drawn, districtName]);

  const chooseMode = (next: Mode) => {
    setMode(next);
    // 눈높이는 가게 앞에 선 모습이라 1층이다
    if (next === "eye" && level !== 1 && track === "page") onFloor?.(1);
  };
  const closeSource = useCallback(() => { setSource(false); sourceButton.current?.focus(); }, []);
  // 창 밖을 누르거나 Esc 를 누르면 「자료와 그림」이 닫힌다. Esc 를 여기서 잡아 패널까지 접히지 않게 한다(TrackMapFrame · MapShell)
  useEffect(() => {
    if (!source) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || isEditableTarget(e.target)) return;
      e.stopImmediatePropagation();
      closeSource();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [source, closeSource]);

  const runs = useMemo(() => sunRuns(sun), [sun]);
  const dots = !building && district.dots.length > 0;
  const keys = <>
    <span><i className="stage-key is-vacant" />빈 층</span>
    <span><i className="stage-key is-probable" />빈 층 추정</span>
    {!building && <span className="is-wide"><i className="stage-key is-house" />빈 층이 있는 건물</span>}
    {dots && <span className="is-wide"><i className="stage-key is-dot" />모양 자료가 없는 건물</span>}
    {!building && <span className="is-wide"><i className="stage-key is-count">12</i>그 둘레의 빈 층 수</span>}
    {!building && <span className="is-wide"><i className="stage-key is-range" />실측 범위</span>}
    {building && <span className="is-wide is-quiet">창 · 외벽 · 실내는 표현용</span>}
  </>;
  return (
    <>
      <div ref={hostRef} className="stage-gl" data-drawn={drawn || undefined} />
      <div ref={labelsRef} className="stage-labels" aria-hidden="true" />
      {pin && (
        <div ref={pinRef} className="stage-pin" aria-hidden="true" hidden>
          <span className="stage-pin-tag"><b>{pin.name}</b>{pin.note && <span>{pin.note}</span>}</span><i className="stage-pin-dot" />
        </div>
      )}
      <div ref={tipRef} className="stage-tip" hidden />
      {!drawn && <p className="stage-wait" role="status">3D 모형을 만들고 있어요</p>}

      <div className="stage-legend">
        {keys}
        <button ref={sourceButton} type="button" aria-expanded={source} aria-controls={sourceId} onClick={() => setSource((v) => !v)}>자료와 그림</button>
      </div>
      <section id={sourceId} className="stage-source" hidden={!source} aria-label="자료에 있는 것과 그린 것">
        <h2>자료에 있는 것과 그린 것</h2>
        <div className="stage-keys">{keys}</div>
        {!building && <p>연두로 물든 건물에 빈 층이 있고, 그 가운데 짙은 띠가 빈 층이에요. 앞 건물에 가린 곳은 비쳐 보이게 했어요. 숫자는 그 둘레의 빈 층을 더한 수예요. 가까이 가면 건물마다 몇 층이 비었는지 적혀요. 「추정」이라고 적힌 층은 층을 모르는 점포가 다른 층이면 비어 있는 자리예요.</p>}
        {dots && <p>동그란 점은 빈 층이 있는데 건물 모양 자료가 없는 곳이에요. 자리만 알아서 건물은 그리지 않고 점만 세웠어요.</p>}
        {!building && <p>굵은 선 안쪽이 실측 범위, 곧 빈 층을 조사한 곳이에요. 상권의 경계는 아니에요. 흰 건물은 조사한 상가이고, 회색 건물은 조사하지 않은 그 밖의 건물이에요.</p>}
        <p>건물 외곽선은 V-World, 높이는 V-World 이고 없으면 층수 × 3.3m 로 추정했어요. 층수와 쓰임새는 건축물대장, 빈 층은 점포 기록 대조예요. 현장은 아직 확인하지 않았어요.</p>
        <p><b>표현용 · 실측 아님</b> 창, 외벽, 간판, 옥상 설비, 실내 칸막이와 가구, 차선과 횡단보도, 나무, 차, 사람은 보기 좋게 그린 것이에요. 상가가 아닌 건물 가운데 높이를 모르는 것은 모두 10m로 그렸고, 땅의 높낮이는 그리지 않았어요.</p>
        <p>도로, 공원, 물, 주변 건물은 © OpenStreetMap 기여자(ODbL)와 East Asian Buildings(CC BY 4.0)이고 Overture Maps로 받았어요. 길 폭은 추정이에요. 해의 위치와 그림자는 그날 그 시각으로 계산해요. 시각 막대의 주황색은 가게 앞에 해가 드는 때예요.</p>
        <label><input type="checkbox" checked={plain} onChange={(e) => setPlain(e.target.checked)} />그린 것은 빼고 자료만 보기</label>
        <button type="button" className="stage-source-close" onClick={closeSource}>닫기</button>
      </section>

      <div className="stage-nav" role="group" aria-label="3D 보기 조작">
        <button type="button" aria-label="북쪽을 위로" onClick={() => engineRef.current?.faceNorth()}>
          <svg viewBox="0 0 32 32" aria-hidden="true"><g ref={needleRef}><path d="M16 5.5 20 17h-8z" fill="#c23b30" /><path d="M16 26.500 12 17h8z" fill="#9aa69e" /></g></svg>
        </button>
        <button type="button" className="is-zoom" aria-label="가까이" onClick={() => engineRef.current?.zoom(0.8)}>+</button>
        <button type="button" className="is-zoom" aria-label="멀리" onClick={() => engineRef.current?.zoom(1.25)}>−</button>
        <button type="button" className="is-home" onClick={() => engineRef.current?.home()}>처음</button>
        <button type="button" className="is-sun" aria-label="계절과 시각" aria-pressed={sunOpen} onClick={() => setSunOpen((v) => !v)}>
          <svg viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="16" cy="16" r="5" />
            <path d="M16 5v2.5M16 24.500V27M5 16h2.500M24.500 16H27M8.200 8.200 10 10M22 22l1.800 1.800M23.800 8.200 22 10M10 22l-1.800 1.800" /></g></svg>
        </button>
      </div>

      <p className="stage-credit">{CREDIT}</p>
      <div className={`stage-bar${sunOpen ? " is-sun-open" : ""}${building ? "" : " is-city"}`}>
        {building && <div className="stage-seg stage-modes" role="group" aria-label="보는 방식">
          {MODES.map((m) => <button key={m.mode} type="button" aria-pressed={mode === m.mode} onClick={() => chooseMode(m.mode)}>{m.label}</button>)}
        </div>}
        <div className="stage-sun">
          <div className="stage-seg" role="group" aria-label="계절">
            {SEASONS.map((s, i) => <button key={s.label} type="button" aria-pressed={season === i} onClick={() => setSeason(i)}>{s.label}</button>)}
          </div>
          <label className="stage-time">
            <span className="stage-lit" aria-hidden="true">{runs.map(([a, b]) => <i key={a} style={{ left: `${a}%`, width: `${b}%` }} />)}</span>
            <input type="range" min={6} max={20} step={0.25} value={shownHour} aria-label="시각" aria-valuetext={clockText(shownHour)}
              onChange={(e) => setHour(Number(e.target.value))} />
            <output>{clockText(shownHour)}</output>
          </label>
        </div>
      </div>
    </>
  );
}

const CANVAS_LABEL = "3D 장면. 끌어서 돌리고, 두 손가락이나 휠로 확대해요. 키보드는 방향키로 돌리고 +, − 로 확대해요.";

/** 해가 드는 시각(분 · 10분 간격) → 시각 막대(6~20시) 위의 토막 [시작 %, 길이 %] */
function sunRuns(at: readonly number[]): [number, number][] {
  const run: [number, number][] = [];
  for (const m of at) {
    const last = run[run.length - 1];
    if (last && m - last[1] <= 10) last[1] = m;
    else run.push([m, m]);
  }
  return run.map(([a, b]) => [((a / 60 - 6) / 14) * 100, Math.max(0.8, ((b + 10 - a) / 60 / 14) * 100)]);
}
