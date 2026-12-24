/**
 * 무대 — 패널 오른쪽, 화면 높이 전체(2026-12-24 사용자 승인 「예시 그대로」). 같은 상권 그림 자료를 **지도** 또는 **3D** 로 보여 준다.
 *
 * - Platform 상권 전체 · Page 고른 건물 · Proposal 고른 층의 실내. 화면을 옮겨도 같은 3D 장면에서 카메라가 이어 간다.
 * - 처음 보기는 기기와 화면이 정한다(`prefer`). 왼쪽 위 「지도 | 3D」를 누르면 그 뒤로는 누른 쪽을 지킨다(이 브라우저).
 * - 3D 를 못 그리는 기기 · 그림 자료가 없는 상권 · 자료에 없는 건물은 지도로 물러난다. 네이버 지도(MapHost)는 늘 그 아래에 살아 있다.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useMapHost } from "@/components/mapHostContext";
import { PlanStill } from "@/components/plan/PlanStill";
import { PlanTools } from "@/components/plan/PlanTools";
import { usePlanMap } from "@/components/plan/usePlanMap";
import type { BuildingTwin, FloorVacancyUnit } from "@/lib/api";
import { loadScene, loadStageTwin, loadVacant, sceneBuilding } from "@/lib/sceneGeo";
import { savedMapBase, savedStageView, saveMapBase, saveStageView, sceneSupport, watchStageView, type StageView as View } from "@/lib/sceneSupport";
import StageScene from "./StageScene";
import { CREDIT } from "./stageText";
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

/** 지도가 먼저다 — 3D 모형은 네이버 지도가 선 뒤에(늦으면 1.8초 뒤에) 짓기 시작한다. Proposal 에는 지도가 없어 기다리지 않는다 */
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

export default function StageView({ track, districtId, districtName, buildingId, buildingName, floor, prefer, onPick, onFloor, onNamed, onView }: StageViewProps) {
  const [support] = useState(sceneSupport);
  const choice = useSyncExternalStore(watchStageView, savedStageView);
  const [base, setBase] = useState(savedMapBase);
  const [failed, setFailed] = useState<"create" | "lost" | null>(null);
  const form = track === "proposal", canPaint = paints();
  const can = support !== "none" && failed !== "create";
  const file = useLoaded(can || (canPaint && (form || base === "plan")) ? districtId : null, () => loadScene(districtId));
  const units = useLoaded(can ? districtId : null, () => loadVacant(districtId));
  const loaded = useLoaded(buildingId && (can || form) ? `${districtId}/${buildingId}` : null, () => loadStageTwin(districtId, buildingId!));
  const twin = buildingId ? loaded : null;
  const { ready, error } = useMapHost();
  const settled = useMapSettled(form, ready, error);
  const drawable = can && file !== null;
  const missing = !!file && !!buildingId && (twin === null || (!!twin && !sceneBuilding(file, twin)));
  const wants = (choice ?? (support === "full" ? prefer : "map")) === "3d";
  const view: View = drawable && wants && failed !== "lost" && !missing ? "3d" : "map";
  const choose = (next: View) => { setFailed((f) => (f === "lost" ? null : f)); saveStageView(next); };
  useEffect(() => { onView?.(view); }, [onView, view]);
  const plan = view === "map" && canPaint && file ? file : null;
  usePlanMap(!form && base === "plan" ? plan : null);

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
    <div className={"stage" + (view === "3d" ? " is-3d" : "")} data-track={track}>
      {drawable && (
        <div className="stage-seg stage-switch" role="group" aria-label="오른쪽 화면에서 볼 것">
          <button type="button" aria-pressed={view === "map"} onClick={() => choose("map")}>지도</button>
          <button type="button" aria-pressed={view === "3d"} onClick={() => choose("3d")}>3D</button>
        </div>
      )}
      {view === "3d" && (file && units !== undefined && settled
        ? <StageScene key={districtId} track={track} file={file} units={units ?? NO_UNITS} districtName={districtName ?? ""} twin={next} name={called} floor={lv}
          onPick={onPick} onFloor={onFloor} onFail={setFailed} />
        : <p className="stage-wait" role="status">3D 모형을 받고 있어요</p>)}
      {plan && form && <PlanStill file={plan} twin={next} name={called} floor={lv} />}
      {/* 네이버 지도를 못 띄웠으면 풀이할 그림도 없다 — 안내(MapHost)만 남긴다 */}
      {!form && view === "map" && canPaint && file !== null && !error && <PlanTools base={base} onBase={(b) => { setBase(b); saveMapBase(b); }} />}
      {/* 그림을 깐 동안에는 자료 출처를 늘 적는다(이용 조건) — 「읽는 법」을 눌러야만 보이면 안 된다 */}
      {!form && plan && base === "plan" && !error && <p className="stage-credit is-map">{CREDIT}</p>}
      {note && <p className="stage-note" role="status">{note}</p>}
    </div>
  );
}
const NO_UNITS: FloorVacancyUnit[] = [];
