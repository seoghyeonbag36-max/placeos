/**
 * 무대 — 패널 오른쪽, 화면 높이 전체(2026-12-24 사용자 승인 「예시 그대로」). 같은 상권 그림 자료를 **지도** 또는 **3D** 로 보여 준다.
 *
 * - Platform 상권 전체 · Page 고른 건물 · Proposal 고른 층의 실내. 화면을 옮겨도 같은 3D 장면에서 카메라가 이어 간다.
 * - 처음 보기는 기기와 화면이 정한다(`prefer`). 왼쪽 위 「지도 | 3D」를 누르면 그 뒤로는 누른 쪽을 지킨다(이 브라우저).
 * - 3D 를 못 그리는 기기 · 그림 자료가 없는 상권 · 자료에 없는 건물은 지도로 물러난다. 네이버 지도(MapHost)는 늘 그 아래에 살아 있다.
 */
import { useEffect, useState } from "react";
import type { BuildingTwin, FloorVacancyUnit } from "@/lib/api";
import { loadScene, loadStageTwin, loadVacant, sceneBuilding, type SceneFile } from "@/lib/sceneGeo";
import { savedStageView, saveStageView, sceneSupport, type StageView as View } from "@/lib/sceneSupport";
import StageScene from "./StageScene";
import "./stage.css";

export interface StageViewProps {
  track: "platform" | "page" | "proposal";
  districtId: string;
  districtName?: string;
  /** 고른 건물. null 이면 상권 전체 */
  buildingId: string | null;
  /** 고른 층. null 이면 빈 층부터 보여 준다 */
  floor: number | null;
  /** 「지도 | 3D」를 누른 적이 없을 때의 보기 */
  prefer: View;
  onPick?: (buildingId: string) => void;
  onFloor?: (lv: number) => void;
}

/** 받은 것은 무엇에 대한 것인지와 같이 둔다 — 상권 · 건물이 바뀌면 지난 값을 쓰지 않는다. undefined = 받는 중, null = 없음 */
function useStageData(districtId: string, buildingId: string | null, wanted: boolean) {
  const [scene, setScene] = useState<{ id: string; file: SceneFile | null; units: FloorVacancyUnit[] | null } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    Promise.all([loadScene(districtId), loadVacant(districtId).catch(() => null)])
      .then(([file, units]) => { if (live) setScene({ id: districtId, file, units }); })
      .catch(() => { if (live) setScene({ id: districtId, file: null, units: null }); });
    return () => { live = false; };
  }, [districtId, wanted]);
  const [picked, setPicked] = useState<{ id: string; twin: BuildingTwin | null } | null>(null);
  useEffect(() => {
    if (!buildingId || !wanted) return;
    let live = true;
    loadStageTwin(districtId, buildingId)
      .then((twin) => { if (live) setPicked({ id: buildingId, twin }); })
      .catch(() => { if (live) setPicked({ id: buildingId, twin: null }); });
    return () => { live = false; };
  }, [districtId, buildingId, wanted]);
  const here = scene?.id === districtId ? scene : null;
  return {
    file: here ? here.file : undefined,
    units: here?.units ?? null,
    twin: !buildingId ? null : picked?.id === buildingId ? picked.twin : undefined,
  };
}

export default function StageView({ track, districtId, districtName, buildingId, floor, prefer, onPick, onFloor }: StageViewProps) {
  const [support] = useState(sceneSupport);
  const [choice, setChoice] = useState(savedStageView);
  const [failed, setFailed] = useState<"create" | "lost" | null>(null);
  const can = support !== "none" && failed !== "create";
  const { file, units, twin } = useStageData(districtId, buildingId, can);
  const drawable = can && file !== null;
  const missing = !!file && !!buildingId && (twin === null || (!!twin && !sceneBuilding(file, twin)));
  const wants = (choice ?? (support === "full" ? prefer : "map")) === "3d";
  const view: View = drawable && wants && failed !== "lost" && !missing ? "3d" : "map";
  const choose = (next: View) => { setFailed((f) => (f === "lost" ? null : f)); setChoice(next); saveStageView(next); };

  // 건물 자료를 받는 동안에는 앞 장면(상권 · 앞 건물)을 그대로 둔다 — 빈 화면을 끼우지 않는다
  const [shown, setShown] = useState<BuildingTwin | null>(null);
  const next = twin === undefined ? shown : twin;
  if (next !== shown) setShown(next);

  const note = failed === "lost" ? "3D 화면이 멈춰 지도로 바꿨어요. 「3D」를 누르면 다시 켜요."
    : wants && missing ? "이 건물은 3D 자료가 없어 지도로 보여 드려요."
      : view === "3d" && file && !units ? "빈 층 자료를 받지 못했어요. 새로 고치면 다시 받아요." : null;
  return (
    <div className={"stage" + (view === "3d" ? " is-3d" : "")} data-track={track}>
      {drawable && (
        <div className="stage-seg stage-switch" role="group" aria-label="오른쪽 화면에서 볼 것">
          <button type="button" aria-pressed={view === "map"} onClick={() => choose("map")}>지도</button>
          <button type="button" aria-pressed={view === "3d"} onClick={() => choose("3d")}>3D</button>
        </div>
      )}
      {view === "3d" && (file
        ? <StageScene key={districtId} track={track} file={file} units={units ?? NO_UNITS} districtName={districtName ?? ""} twin={next} floor={next?.id === buildingId ? floor : null}
          onPick={onPick} onFloor={onFloor} onFail={setFailed} />
        : <p className="stage-wait" role="status">3D 모형을 받고 있어요</p>)}
      {note && <p className="stage-note" role="status">{note}</p>}
    </div>
  );
}
const NO_UNITS: FloorVacancyUnit[] = [];
