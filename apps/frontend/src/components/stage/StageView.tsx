/**
 * 무대 — 패널 오른쪽, 화면 높이 전체(2026-12-24 사용자 승인 「예시 그대로」). 같은 상권 그림 자료를 **지도** 또는 **3D** 로 보여 준다.
 *
 * - Platform 상권 전체 · Page 고른 건물 · Proposal 고른 층의 실내. 화면을 옮겨도 같은 3D 장면에서 카메라가 이어 간다.
 * - 처음 보기는 기기와 화면이 정한다(`prefer`). 왼쪽 위 「지도 | 3D」를 누르면 그 뒤로는 누른 쪽을 지킨다(이 브라우저).
 * - 3D 를 못 그리는 기기 · 그림 자료가 없는 상권 · 자료에 없는 건물은 지도로 물러난다. 네이버 지도(MapHost)는 늘 그 아래에 살아 있다.
 * - 지도는 세 화면이 같은 것을 쓴다(2026-12-25 사용자 요청 「Proposal에도 Platform, Page와 같은 지도 형식」). Proposal 은 Platform 과 같은 빈 층
 *   지도에 희망서를 쓰는 자리를 짚고(PickedPlace), 눌러서 자리를 바꾸지는 않는다. 네이버 지도를 못 띄우면 그림 지도로 물러난다(PlanStill).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useMapHost } from "@/components/mapHostContext";
import { NameEdges } from "@/components/plan/NameEdges";
import { PickedPlace } from "@/components/plan/PickedPlace";
import { PlanStill } from "@/components/plan/PlanStill";
import { PlanTools } from "@/components/plan/PlanTools";
import { useListed, usePlanMap, useSplitNames } from "@/components/plan/usePlanMap";
import type { BuildingTwin, FloorVacancyUnit } from "@/lib/api";
import type { NaverMap } from "@/lib/naverTypes";
import { loadScene, loadStageTwin, loadVacant, sceneBuilding, sceneDistrict, toLatLng, toLocal, unitsByBuilding, type SceneFile } from "@/lib/sceneGeo";
import { savedMapBase, savedStageView, saveMapBase, saveStageView, sceneSupport, watchStageView, type StageView as View } from "@/lib/sceneSupport";
import { isDot, vacancyMarks, type VacancyMark } from "@/lib/vacancyMarks";
import StageScene from "./StageScene";
import { usePointed, usePointedMarker } from "./pointedPlace";
import { CREDIT, placeTip, vacancyTip, writeTip } from "./stageText";
import "./stage.css";

export interface StageViewProps {
  track: "platform" | "page" | "proposal";
  districtId: string;
  districtName?: string;
  /** 고른 건물. null 이면 상권 전체 */
  buildingId: string | null;
  /** 패널이 부르는 이름 — 목록과 3D 는 이름의 출처가 달라(지번 · 대장) 같은 건물이 두 이름으로 보인다. 아는 대로 패널에 맞춘다 */
  buildingName?: string;
  /** 고른 층. null 이면 빈 층부터 보여 준다 */
  floor: number | null;
  /** 「지도 | 3D」를 누른 적이 없을 때의 보기 */
  prefer: View;
  /** 지도에 업종 칩이 서는 단계인가(Platform 「어울리는 업종」) — 그동안은 빈 층 숫자를 적지 않는다. 면과 범위선은 그대로다 */
  chips?: boolean;
  onPick?: (buildingId: string) => void;
  onFloor?: (lv: number) => void;
  /** 고른 건물의 이름을 알았다 — 희망서를 링크로 바로 열면 이름을 아는 화면이 무대뿐이다(탭 아래 글이 쓴다) */
  onNamed?: (kind: "building", id: string, name: string) => void;
  /** 지금 무엇을 보이는가 — Page 의 레이어 단추가 쓴다(3D 에서 누르면 지도로 돌아간다) */
  onView?: (view: View) => void;
}

/** 받은 것은 무엇에 대한 것인지와 같이 둔다 — 상권 · 건물이 바뀌면 지난 값을 쓰지 않는다. undefined = 받는 중(또는 받지 않음), null = 없음 */
function useLoaded<T>(key: string | null, load: () => Promise<T>): T | null | undefined {
  const [got, setGot] = useState<{ key: string; value: T | null } | null>(null);
  const loader = useRef(load);
  useLayoutEffect(() => { loader.current = load; });
  useEffect(() => {
    if (key === null) return;
    let live = true;
    loader.current().then((value) => { if (live) setGot({ key, value }); }, () => { if (live) setGot({ key, value: null }); });
    return () => { live = false; };
  }, [key]);
  return key !== null && got?.key === key ? got.value : undefined;
}

/** 지도가 먼저다 — 3D 모형은 네이버 지도가 선 뒤에(늦으면 1.8초 뒤에) 짓기 시작한다. Proposal 은 3D 로 열리면 지도를 아직 받지 않아(MapHost `idle`) 기다리지 않는다 */
const MAP_FIRST_MS = 1800;
function useMapSettled(skip: boolean, ready: boolean, error: string | null): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (skip) return;
    const t = window.setTimeout(() => setLate(true), MAP_FIRST_MS);
    return () => window.clearTimeout(t);
  }, [skip]);
  return skip || ready || !!error || late;
}

/** 지도를 캔버스에 그릴 수 있는가 — jsdom 과 아주 옛 브라우저에는 Path2D 가 없다 */
const paints = () => typeof Path2D !== "undefined";

export default function StageView({ track, districtId, districtName, buildingId, buildingName, floor, prefer, chips = false, onPick, onFloor, onNamed, onView }: StageViewProps) {
  const [support] = useState(sceneSupport);
  const choice = useSyncExternalStore(watchStageView, savedStageView);
  const [base, setBase] = useState(savedMapBase);
  const [failed, setFailed] = useState<"create" | "lost" | null>(null);
  const form = track === "proposal", canPaint = paints(), marking = track !== "page" && canPaint;
  const can = support !== "none" && failed !== "create";
  const file = useLoaded(can || marking || (canPaint && base !== "naver") ? districtId : null, () => loadScene(districtId));
  const units = useLoaded(can || marking ? districtId : null, () => loadVacant(districtId));
  const loaded = useLoaded(buildingId && (can || form) ? `${districtId}/${buildingId}` : null, () => loadStageTwin(districtId, buildingId!));
  const twin = buildingId ? loaded : null;
  const { map, ready, error } = useMapHost();
  const settled = useMapSettled(form, ready, error);
  const drawable = can && file !== null;
  const missing = !!file && !!buildingId && (twin === null || (!!twin && !sceneBuilding(file, twin)));
  const wants = (choice ?? (support === "full" ? prefer : "map")) === "3d";
  const view: View = drawable && wants && failed !== "lost" && !missing ? "3d" : "map";
  const choose = (next: View) => { setFailed((f) => (f === "lost" ? null : f)); saveStageView(next); };
  useEffect(() => { onView?.(view); }, [onView, view]);
  const plan = view === "map" && canPaint && file ? file : null;
  // 빈 층은 Platform · Proposal 지도에 얹는다 — Page 는 검색 · 조건을 따라야 해서 제 목록으로 그린다(MapShell)
  const marks = useMemo(() => (marking && file && units ? vacancyMarks(sceneDistrict(file, units, districtName ?? "")) : null), [marking, file, units, districtName]);
  const names = useMemo(() => (marking && units ? unitsByBuilding(units) : null), [marking, units]);
  const root = useRef<HTMLDivElement>(null), tipRef = useRef<HTMLDivElement>(null);
  const onVacant = (hit: readonly VacancyMark[], x: number, y: number, tapped: boolean) => {
    const tip = tipRef.current, host = root.current;
    if (!tip || !host || !file) return;
    // Proposal 에서는 눌러도 자리를 바꾸지 않는다 — 적던 희망서가 다른 건물 것이 된다. 대신 그 건물의 말풍선을 띄운다(손가락으로는 올려 볼 수 없다)
    const goes = tapped && !(form && hit.length === 1);
    tip.hidden = !hit.length || goes;
    if (goes) {
      // 업종 칩이 서 있는 동안에는 칩을 고르는 중이다 — 옆 건물을 잘못 눌러 Page 로 넘어가지 않게 한다
      if (hit.length > 1) { if (map) closeIn(map, file, hit); } else if (hit.length && !chips) onPick?.(hit[0].id);
      return;
    }
    if (!hit.length) return;
    writeTip(tip, vacancyTip(hit, names?.get(hit[0].id)));
    placeTip(tip, host, x, y);
  };
  const over = view === "map" ? marks : null;
  // 눌러 띄운 말풍선은 지도를 다시 만지면 걷는다 — 화면에 붙어 있어 지도를 끌면 다른 건물 위에 남는다
  useEffect(() => {
    const el = form && over ? map?.getElement?.() : null, hide = () => { if (tipRef.current) tipRef.current.hidden = true; };
    el?.addEventListener("pointerdown", hide, true);
    return () => el?.removeEventListener("pointerdown", hide, true);
  }, [form, over, map]);
  // 이름을 따로 띄우는 바탕 — 지도를 한 번이라도 볼 때 나누고, 그 뒤로는 3D 를 오가도 그대로 둔다(타일을 다시 받지 않게).
  // 나누지 못하면(SDK 에 없거나 지도가 아직 없으면) 네이버 지도 그대로에 빈 층만 얹는다
  const [looked, setLooked] = useState(view === "map");
  if (view === "map" && !looked) setLooked(true);
  const split = useSplitNames(canPaint && base === "mixed" && looked && file !== null), under = base === "mixed" && !split ? "naver" : base;
  // Page 의 빈 건물은 MapShell 이 제 검색 · 조건으로 고른 것을 받아 이름 아래에 칠한다. 숫자와 실측 범위는 Platform · Proposal 의 것이다
  const listed = useListed();
  // Page 의 목록에서 가리킨 건물 — 누르기 전에 오른쪽 화면에서 어디인지 짚는다(지도는 마커, 3D 는 StageScene 의 표시)
  const pointed = usePointed();
  const pin = track === "page" ? pointed : null;
  usePointedMarker(view === "map" && !error ? map : null, pin);
  const painted = useMemo(() => (track === "page" && split && file && listed
    ? listed.map((b): VacancyMark => ({ id: b.id, k: 0, x: 0, y: 0, ring: b.ring.map(([lng, lat]) => toLocal(file.o, lat, lng)), levels: [], guess: [], sure: b.sure })) : null), [track, split, file, listed]);
  const soft = track !== "page";
  usePlanMap(plan && (under !== "naver" || over) ? { file: plan, base: under, marks: over ?? painted, range: !!over, pins: !!over && !chips, soft } : null, marking ? onVacant : undefined,
    marking && view === "map" && (file === undefined || (!!file && units === undefined)));

  const nameFound = form && !buildingName ? twin?.name : null;
  useEffect(() => { if (nameFound && buildingId) onNamed?.("building", buildingId, nameFound); }, [nameFound, buildingId, onNamed]);

  // 건물 자료를 받는 동안에는 앞 장면(상권 · 앞 건물)을 그대로 둔다 — 빈 화면을 끼우지 않는다
  const [shown, setShown] = useState<BuildingTwin | null>(null);
  const next = twin === undefined ? shown : twin;
  if (next !== shown) setShown(next);
  const here = next?.id === buildingId, lv = here ? floor : null;
  const [lastName, setLastName] = useState<string>();
  const called = here ? buildingName : lastName;
  if (called !== lastName) setLastName(called);

  const note = failed === "lost" ? "3D 화면이 멈춰 지도로 바꿨어요. 「3D」를 누르면 다시 켜요."
    : wants && missing ? "이 건물은 3D 자료가 없어 지도로 보여 드려요."
      : view === "3d" && file && units === null ? "빈 층 자료를 받지 못했어요. 새로 고치면 다시 받아요." : null;
  return (
    <div ref={root} className={"stage" + (view === "3d" ? " is-3d" : "")} data-track={track}>
      {drawable && (
        <div className="stage-seg stage-switch" role="group" aria-label="오른쪽 화면에서 볼 것">
          <button type="button" aria-pressed={view === "map"} onClick={() => choose("map")}>지도</button>
          <button type="button" aria-pressed={view === "3d"} onClick={() => choose("3d")}>3D</button>
        </div>
      )}
      {view === "3d" && (file && units !== undefined && settled
        ? <StageScene key={form ? `${districtId} form` : districtId} track={track} file={file} units={units ?? NO_UNITS} districtName={districtName ?? ""} twin={next} name={called} floor={lv}
          onPick={onPick} onFloor={onFloor} onFail={setFailed} pointed={pin} />
        : <p className="stage-wait" role="status">3D 모형을 받고 있어요</p>)}
      {split && <NameEdges />}
      {form && (error ? plan && <PlanStill file={plan} twin={next} name={called} floor={lv} />
        : <PickedPlace file={file ?? null} twin={next} name={called} floor={lv} shown={view === "map"} waiting={twin === undefined} />)}
      {/* 네이버 지도를 못 띄웠으면 풀이할 그림도 없다 — 안내(MapHost)만 남긴다 */}
      {view === "map" && canPaint && file !== null && !error && <PlanTools base={base} drawn={under} vacant={!!over} soft={soft} dots={!!over?.some(isDot)} chips={chips} form={form} picked={form && !!next}
        onBase={(b) => { setBase(b); saveMapBase(b); }} />}
      {/* 그림을 깐 동안에는 자료 출처를 늘 적는다(이용 조건) — 「읽는 법」을 눌러야만 보이면 안 된다 */}
      {plan && base === "plan" && !error && <p className="stage-credit is-map">{CREDIT}</p>}
      {over && <div ref={tipRef} className="stage-tip" hidden />}
      {note && <p className="stage-note" role="status">{note}</p>}
    </div>
  );
}
const NO_UNITS: FloorVacancyUnit[] = [];

/** 숫자를 누르면 그 묶음이 화면에 차게 다가간다 — 건물이 한 채씩 보이는 배율(17)보다 멀지는 않게 */
function closeIn(map: NaverMap, file: SceneFile, marks: readonly VacancyMark[]): void {
  const maps = window.naver?.maps;
  if (!maps) return;
  const xs = marks.map((m) => m.x), ys = marks.map((m) => m.y), at = (x: number, y: number) => new maps.LatLng(...toLatLng(file.o, x, y));
  const zoom = Math.max(17, map.getZoom() + 1);
  map.setCenter(at((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2));
  map.setZoom(zoom);
}
