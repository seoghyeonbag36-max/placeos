import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import EvidenceBadge from "@/components/EvidenceBadge";
import type { BuildingTwin, TwinFloor } from "@/lib/api";
import { ledgerNote } from "@/lib/twinLedger";
import { storesNote, unitOfPiece, unitStoreState } from "@/lib/twinStores";
import { VAC_LOOK } from "@/lib/vacancyLook";
import { usePlanOverlays, type PlanOverlay, type PlanOverlays } from "./planOverlays";
import { boundsOf, countUnits, entryText, frontRoad, isVacantStatus, meterText, planBarMeters, planLayout, ringArea, ringToLocal, scaleBarMeters, TWIN_STATUS,
  windowSpans, type PlanPiece, type Point } from "@/lib/twinGeometry";

const m2 = (v: number) => `${Math.round(v).toLocaleString("ko-KR")}㎡`;
/** 가장 넓은 조각(라벨 자리) */
const largest = (ps: PlanPiece[]) => ps.reduce<PlanPiece | null>((a, c) => (!a || ringArea(c.poly) > ringArea(a.poly) ? c : a), null);
const along = (p: Point, d: Point, k: number): Point => [p[0] + d[0] * k, p[1] + d[1] * k];

export type { PlanOverlay, PlanOverlays } from "./planOverlays";

// ── 배치 계산(패널 · 평면 2D 공통) ─────────────────────────────────────────────────
/** 3D 트윈의 개략 배치와 같은 칸(`planLayout` — 같은 입력 · 1층이면 주 출입구까지) */
function usePlanModel(twin: BuildingTwin, floor: TwinFloor) {
  const pts = useMemo(() => ringToLocal(twin.ring, twin.lat, twin.lng), [twin.ring, twin.lat, twin.lng]);
  const front = useMemo(() => frontRoad(pts, twin.roads, twin.road_check?.found ? twin.road_check.name : null, twin.lat, twin.lng),
    [pts, twin.roads, twin.road_check, twin.lat, twin.lng]);
  const exclEst = floor.excl_est?.m2 ?? null;
  // 대장 실시간 — 승강기 대수(표제부) · 이 층 계단실 넓이(층별개요). 조회가 안 되면 승강기는 그리지 않는다(지어내지 않는다)
  const live = twin.ledger_live?.status === "ok" ? twin.ledger_live : null;
  const nEv = live?.elevators ? live.elevators.passenger + live.elevators.emergency : 0;
  const stairM2 = live?.floors?.[String(floor.lv)]?.stair_m2 ?? null;
  const multiStory = twin.floors_above + twin.floors_below > 1;
  const ground = floor.lv === 1;
  const plan = useMemo(() => planLayout(pts, floor.units ?? [], floor.area_m2, { front: front?.dir, exclEst, elevators: nEv, stairM2, multiStory, ground }),
    [pts, floor.units, floor.area_m2, front, exclEst, nEv, stairM2, multiStory, ground]);
  // 창 — 3D 외벽과 같은 규칙(windowSpans). 지상층만 · 표현용(실측 아님)
  const windows = useMemo(() => (floor.lv > 0 ? windowSpans(pts) : []), [pts, floor.lv]);
  return { pts, front, live, nEv, plan, windows };
}
type PlanModel = ReturnType<typeof usePlanModel>;
type Selection = { lv: number; index: number } | null;
interface Box { x: number; y: number; w: number; h: number }

function planFacts(cells: PlanPiece[]) {
  return {
    nUnits: countUnits(cells),   // 조각 수가 아니라 호실 수(한 호실이 두 조각일 수 있다)
    lease: largest(cells.filter((c) => c.kind === "lease")),
    common: largest(cells.filter((c) => c.kind === "common")),
    stair: largest(cells.filter((c) => c.kind === "stair")),
    evs: cells.filter((c) => c.kind === "ev"),
    laid: cells.some((c) => c.kind === "unit" || c.kind === "lease"),
  };
}

function planAria(floor: TwinFloor, m: PlanModel) {
  const f = planFacts(m.plan.pieces);
  return `${floor.label} 개략 배치도${f.nUnits ? ` · 호실 ${f.nUnits}개 개략 칸` : ""}${f.lease ? " · 임대 공간과 공용" : ""}${m.windows.length ? ` · 창 ${m.windows.length}개(표현용)` : ""}${m.plan.frontEdge && m.front ? ` · 전면 ${m.front.name}` : ""}`;
}

/** 출입문 안내 — 3D 내부 라벨과 같은 말(개략) */
const doorSub = (lv: number, kind: "main" | "unit", frontName: string | null, nEv: number) => (kind === "main"
  ? `전면${frontName ? ` ${frontName}` : ""}에서 바로 진입`
  : lv > 1 ? (nEv > 0 ? "계단·승강기 홀에서 진입" : "계단 홀에서 진입") : "공용 계단에서 진입");

/**
 * 배치도 그림(SVG 안쪽) — 오른쪽 패널(북쪽 위)과 가운데 평면 2D(도로 쪽 아래로 돌림)가 같이 쓴다.
 * 모양(칸 · 외곽선 · 창 · 출입구)은 돌린 묶음 안에 그리고, 글자는 돌리지 않고 그 자리(T)에 놓는다 — 글자가 눕지 않게.
 */
function PlanDrawing({ twin, floor, m, theta, variant, overlay, selection, onSelect, box }: {
  twin: BuildingTwin; floor: TwinFloor; m: PlanModel; theta: number; variant: "panel" | "viewer";
  overlay: PlanOverlay | undefined; selection: Selection; onSelect: (s: Selection) => void; box: Box;
}) {
  const clip = useId();
  const hatch = `${clip}-hatch`;
  const look = VAC_LOOK[TWIN_STATUS[floor.status].vac];
  const { pts, plan, windows, front, nEv } = m;
  const { pieces: cells, areas, frontEdge, entries } = plan;
  const b = boundsOf(pts);
  const big = Math.max(b.w, b.h) || 1;
  const fs = big * 0.032;
  const cs = Math.cos(theta), sn = Math.sin(theta);
  /** 로컬(동·북 m) → 화면(돌리고 y 뒤집기). θ=0 이면 북쪽 위 */
  const T = (p: Point): Point => [p[0] * cs - p[1] * sn, -(p[0] * sn + p[1] * cs)];
  /** 돌린 묶음 안 — y 만 뒤집는다 */
  const S = (p: Point) => `${p[0].toFixed(2)} ${(-p[1]).toFixed(2)}`;
  const path = pts.map((p, i) => `${i ? "L" : "M"}${S(p)}`).join(" ") + " Z";
  const labelled = cells.length <= 40;
  // 한 호실이 두 줄에 걸치면 조각이 둘이다 — 라벨 · 버튼은 가장 큰 조각 하나에만 단다
  const mainPiece = new Map<string, number>();
  cells.forEach((c, i) => {
    if (c.kind !== "unit") return;
    const key = `${c.ho}|${c.area}`, j = mainPiece.get(key);
    if (j === undefined || ringArea(c.poly) > ringArea(cells[j].poly)) mainPiece.set(key, i);
  });
  const { lease, common, stair, evs } = planFacts(cells);
  const vacant = isVacantStatus(floor.status);
  // 상가정보 대조(2026-11-09) — 호실 칸에 영업 기록 · 기록 없음을 칠한다(공실 확정이 아니다)
  const storeOf = (c: PlanPiece) => (twin.stores_live && c.kind === "unit" ? unitOfPiece(floor, c.ho ?? null, c.area) : undefined);
  const deg = (-theta * 180) / Math.PI;
  const doorL = Math.min(4, Math.max(1.2, big * 0.08));
  const at = (p: Point) => { const q = T(p); return { x: q[0], y: q[1] }; };
  const tb = boundsOf(pts.map(T));
  const bar = planBarMeters(big);
  const frontAt = front ? at(along(front.edge, front.dir, big * 0.11)) : null;
  return (
    <>
      <defs>
        <clipPath id={clip}><path d={path} /></clipPath>
        <pattern id={`${clip}-stair`} width={big * 0.022} height={big * 0.022} patternUnits="userSpaceOnUse">
          <rect width={big * 0.022} height={big * 0.022} className="twin3d-plan-stair-bg" />
          <line x1="0" y1="0" x2="0" y2={big * 0.022} className="twin3d-plan-stair-line" style={{ strokeWidth: big * 0.003 }} />
        </pattern>
        {/* 빈 층 — 3D 내부와 같은 생김새(공실확정 꽉 찬 연두 · 공실의심 빗금) */}
        <pattern id={hatch} width={big * 0.035} height={big * 0.035} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={big * 0.035} height={big * 0.035} style={{ fill: look.fill }} />
          {look.stripe && <line x1={big * 0.0175} y1="0" x2={big * 0.0175} y2={big * 0.035} style={{ strokeWidth: big * 0.0175, stroke: look.stripe }} />}
        </pattern>
      </defs>
      <g transform={theta ? `rotate(${deg.toFixed(3)})` : undefined}>
        <path d={path} className="twin3d-plan-floor" vectorEffect="non-scaling-stroke" />
        <g clipPath={`url(#${clip})`}>
          {cells.map((c, i) => {
            const poly = c.poly.map(([x, y]) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join(" ");
            const isMain = c.kind === "unit" && mainPiece.get(`${c.ho}|${c.area}`) === i;
            const unitIndex = isMain ? floor.units?.findIndex(u => u.ho === c.ho && u.area_m2 === c.area) ?? -1 : -1;
            const active = selection?.lv === floor.lv && selection.index === unitIndex && unitIndex >= 0;
            const choose = () => { if (unitIndex >= 0) onSelect({ lv: floor.lv, index: unitIndex }); };
            const su = storeOf(c);
            const cls = c.kind === "unit" ? `twin3d-plan-cell${su ? ` is-${unitStoreState(su)}` : ""}` : c.kind === "lease" ? "twin3d-plan-lease" : c.kind === "common" ? "twin3d-plan-common"
              : c.kind === "stair" ? "twin3d-plan-stair" : c.kind === "ev" ? "twin3d-plan-ev" : "twin3d-plan-rest";
            return (
              <g key={i}>
                <polygon points={poly} className={cls} vectorEffect="non-scaling-stroke"
                  role={unitIndex >= 0 ? "button" : undefined} tabIndex={unitIndex >= 0 ? 0 : undefined}
                  aria-label={unitIndex >= 0 ? `${c.ho ?? "호수 미상"}호 개략 칸 선택` : undefined} aria-pressed={unitIndex >= 0 ? active : undefined}
                  onClick={choose} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(); } }}
                  style={c.kind === "stair" ? { fill: `url(#${clip}-stair)` } : active || (c.kind === "unit" && selection?.lv === floor.lv && floor.units?.[selection.index]?.ho === c.ho && floor.units?.[selection.index]?.area_m2 === c.area) ? { fill: "var(--track-page-soft)", stroke: "var(--track-page)", strokeWidth: 3 }
                    : c.kind === "lease" && vacant ? { fill: `url(#${hatch})` } : undefined}>
                  <title>{c.kind === "unit" ? `${c.ho ?? "호수 미상"} · 전용 ${c.area.toFixed(1)}㎡(전유부)${su?.store ? ` · 상가정보 ${su.store.name}` : su && unitStoreState(su) === "none" ? " · 상가정보 기록 없음(공실 가능 · 현장 미확인)" : ""}`
                    : c.kind === "lease" ? `임대 공간 · 전용 약 ${m2(c.area)}(추정)${vacant ? " · 공실 층" : ""}`
                      : c.kind === "common" ? `공용(화장실·복도 등) · 이 칸 ${m2(c.area)}`
                        : c.kind === "stair" ? `계단 · ${areas.stair?.measured ? `대장 계단실 ${m2(c.area)}` : "넓이·자리 개략"}`
                          : c.kind === "ev" ? "승강기(대장 표제부 대수 · 자리·크기 개략)" : `공용·기타 · ${m2(c.area)}`}</title>
                </polygon>
                {c.kind === "ev" && c.poly.length === 4 && (
                  <path d={`M${S(c.poly[0])} L${S(c.poly[2])} M${S(c.poly[1])} L${S(c.poly[3])}`} className="twin3d-plan-ev-x" vectorEffect="non-scaling-stroke" />
                )}
              </g>
            );
          })}
          {overlay && (
            <image href={overlay.url} x={b.minX} y={-b.maxY} width={b.w} height={b.h} opacity={overlay.opacity} preserveAspectRatio="xMidYMid meet"
              transform={`rotate(${overlay.rotate} ${b.cx} ${-b.cy}) translate(${b.cx} ${-b.cy}) scale(${overlay.scale}) translate(${-b.cx} ${-b.cy})`} />
          )}
        </g>
        <path d={path} className="twin3d-plan-outline" vectorEffect="non-scaling-stroke" />
        {windows.length > 0 && (
          <g className="twin3d-plan-windows" aria-hidden>
            {windows.map((w, i) => (
              <g key={i}>
                <line x1={w.a[0]} y1={-w.a[1]} x2={w.b[0]} y2={-w.b[1]} className="twin3d-plan-window" vectorEffect="non-scaling-stroke" />
                <line x1={w.a[0]} y1={-w.a[1]} x2={w.b[0]} y2={-w.b[1]} className="twin3d-plan-glass" vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </g>
        )}
        {/* 전면(도로 쪽)은 창 띠 위에 그린다 — 창에 가려 전면 선이 끊겨 보이지 않게 */}
        {frontEdge && <line x1={frontEdge[0][0]} y1={-frontEdge[0][1]} x2={frontEdge[1][0]} y2={-frontEdge[1][1]} className="twin3d-plan-frontline" vectorEffect="non-scaling-stroke" />}
        {/* 출입구(개략) — 문 자리를 비우고 문짝 호 · 들어가는 화살표. 1층은 전면 가운데 양여닫이, 위층은 계단·승강기 홀 앞 */}
        {entries.map((e, i) => {
          const tip = along(e.at, e.dir, e.kind === "main" ? doorL * 0.7 : doorL);
          const start = along(e.at, e.dir, e.kind === "main" ? -doorL : -doorL * 0.35);
          const head = Math.max(0.45, doorL * 0.3);
          const base = along(tip, e.dir, -head);
          const n: Point = [-e.dir[1], e.dir[0]];
          const leaf = e.leaves === 2 ? e.width / 2 : e.width;
          const mid: Point = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
          const swings: [Point, Point][] = e.leaves === 2 ? [[e.a, mid], [e.b, mid]] : [[e.a, e.b]];
          return (
            <g key={`e${i}`} className={`twin3d-plan-entry is-${e.kind}`} aria-hidden>
              <line x1={e.a[0]} y1={-e.a[1]} x2={e.b[0]} y2={-e.b[1]} className="twin3d-plan-door-gap" vectorEffect="non-scaling-stroke" />
              {swings.map(([h, closed], j) => {
                const open = along(h, e.dir, leaf);
                // 열린 자리(v)에서 닫힌 자리(u)로 도는 호 — 화면(y 아래) 외적이 양수면 시계 방향
                const v = [open[0] - h[0], -(open[1] - h[1])], u = [closed[0] - h[0], -(closed[1] - h[1])];
                const sweep = v[0] * u[1] - v[1] * u[0] > 0 ? 1 : 0;
                return <path key={j} d={`M${S(h)} L${S(open)} A${leaf.toFixed(2)} ${leaf.toFixed(2)} 0 0 ${sweep} ${S(closed)}`} className="twin3d-plan-door" vectorEffect="non-scaling-stroke" />;
              })}
              <line x1={start[0]} y1={-start[1]} x2={base[0]} y2={-base[1]} className="twin3d-plan-arrow" vectorEffect="non-scaling-stroke" />
              <polygon points={[tip, along(base, n, head * 0.6), along(base, n, -head * 0.6)].map((p) => `${p[0].toFixed(2)},${(-p[1]).toFixed(2)}`).join(" ")} className="twin3d-plan-arrowhead" />
            </g>
          );
        })}
      </g>
      {labelled && cells.map((c, i) => {
        if (c.kind !== "unit" || mainPiece.get(`${c.ho}|${c.area}`) !== i || c.w <= big * 0.09 || c.h <= big * 0.05) return null;
        const p = at(c.at), two = c.w > big * 0.16 && c.h > big * 0.1;
        return (
          <text key={`t${i}`} x={p.x} y={p.y} className="twin3d-plan-text" style={{ fontSize: fs }}>
            <tspan x={p.x} dy={two ? -fs * 0.5 : 0} className="twin3d-plan-ho">{c.ho}</tspan>
            {two && <tspan x={p.x} dy={fs * 1.2} className="twin3d-plan-sub">전용 {c.area.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}㎡</tspan>}
          </text>
        );
      })}
      {lease && (() => { const p = at(lease.at); return (
        <text x={p.x} y={p.y} className="twin3d-plan-text" style={{ fontSize: fs * 1.1 }}>
          <tspan x={p.x} dy={-fs * 0.6} className="twin3d-plan-ho">임대 공간{vacant ? " · 공실" : ""}</tspan>
          <tspan x={p.x} dy={fs * 1.3} className="twin3d-plan-sub">전용 약 {m2(areas.excl)}(추정)</tspan>
        </text>
      ); })()}
      {common && areas.common > 0 && (() => { const p = at(common.at); return (
        <text x={p.x} y={p.y} className="twin3d-plan-text" style={{ fontSize: fs * 0.9 }}>
          <tspan x={p.x} dy={-fs * 0.5} className="twin3d-plan-ho">공용 {areas.exclEstimated ? "약 " : ""}{m2(areas.common)}</tspan>
          <tspan x={p.x} dy={fs * 1.1} className="twin3d-plan-sub">{stair || evs.length ? "화장실·복도 등" : "계단·화장실 등"}</tspan>
        </text>
      ); })()}
      {stair && (() => { const p = at(stair.at); return <text x={p.x} y={p.y} className="twin3d-plan-text twin3d-plan-tag" style={{ fontSize: fs * 0.9, strokeWidth: fs * 0.25 }}>계단</text>; })()}
      {evs.length > 0 && (() => { const p = at(evs[0].at); return <text x={p.x} y={p.y} className="twin3d-plan-text twin3d-plan-tag" style={{ fontSize: fs * 0.85, strokeWidth: fs * 0.25 }}>EV{evs.length > 1 ? `×${evs.length}` : ""}</text>; })()}
      {variant === "viewer" && entries.map((e, i) => {
        const p = at(along(e.at, e.dir, (e.kind === "main" ? doorL * 0.7 : doorL) + fs * 0.4));
        return (
          <text key={`el${i}`} x={p.x + fs * 0.5} y={p.y} className="twin3d-plan-entry-text" style={{ fontSize: fs * 0.9, strokeWidth: fs * 0.25 }}>
            <tspan x={p.x + fs * 0.5} className="twin3d-plan-entry-name">{e.kind === "main" ? "주 출입구" : "출입문"}</tspan>
            <tspan x={p.x + fs * 0.5} dy={fs * 1.1} className="twin3d-plan-entry-sub">{doorSub(floor.lv, e.kind, front?.name ?? null, nEv)}</tspan>
          </text>
        );
      })}
      {front && frontAt && (
        <text x={frontAt.x} y={frontAt.y} className="twin3d-plan-front" style={{ fontSize: big * 0.045 }}>▼ 전면 · {front.name}</text>
      )}
      {variant === "panel" ? (
        /* 축척 막대 · 방위(화면 위 = 북) */
        <g aria-hidden className="twin3d-plan-scale">
          <line x1={box.x + big * 0.06} y1={box.y + box.h - big * 0.07} x2={box.x + big * 0.06 + bar} y2={box.y + box.h - big * 0.07} vectorEffect="non-scaling-stroke" />
          <text x={box.x + big * 0.06 + bar + big * 0.015} y={box.y + box.h - big * 0.07} style={{ fontSize: fs * 0.9 }}>{meterText(bar)}</text>
          <text x={box.x + box.w - big * 0.07} y={box.y + big * 0.09} className="twin3d-plan-north" style={{ fontSize: fs * 1.1 }}>N ▲</text>
        </g>
      ) : (
        /* 치수(돌린 외곽선의 화면 폭 · 깊이) */
        <g aria-hidden className="twin3d-plan-dim">
          {(() => {
            const y = tb.maxY + big * 0.25, x = tb.maxX + big * 0.08, t = big * 0.014;
            return (
              <>
                <line x1={tb.minX} y1={y} x2={tb.maxX} y2={y} vectorEffect="non-scaling-stroke" />
                <line x1={tb.minX} y1={y - t} x2={tb.minX} y2={y + t} vectorEffect="non-scaling-stroke" />
                <line x1={tb.maxX} y1={y - t} x2={tb.maxX} y2={y + t} vectorEffect="non-scaling-stroke" />
                <text x={tb.cx} y={y + fs * 1.3} style={{ fontSize: fs * 0.8 }}>폭 약 {tb.w.toFixed(1)}m (외곽선 기준)</text>
                <line x1={x} y1={tb.minY} x2={x} y2={tb.maxY} vectorEffect="non-scaling-stroke" />
                <line x1={x - t} y1={tb.minY} x2={x + t} y2={tb.minY} vectorEffect="non-scaling-stroke" />
                <line x1={x - t} y1={tb.maxY} x2={x + t} y2={tb.maxY} vectorEffect="non-scaling-stroke" />
                <text transform={`translate(${(x + fs * 1.1).toFixed(2)} ${tb.cy.toFixed(2)}) rotate(90)`} style={{ fontSize: fs * 0.8 }}>깊이 약 {tb.h.toFixed(1)}m</text>
              </>
            );
          })()}
        </g>
      )}
    </>
  );
}

function UploadControls({ ov, lv, note }: { ov: PlanOverlays; lv: number; note: string }) {
  const overlay = ov.get(lv);
  return (
    <>
      <label className="twin3d-btn">
        도면 올리기
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => { ov.load(lv, e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {overlay && <button type="button" className="twin3d-btn" onClick={() => ov.clear(lv)}>도면 지우기</button>}
      <span className="twin3d-note">{note}</span>
    </>
  );
}

function OverlaySliders({ ov, lv }: { ov: PlanOverlays; lv: number }) {
  const overlay = ov.get(lv);
  if (!overlay) return null;
  return (
    <div className="twin3d-sliders">
      <span className="twin3d-tag">사용자 제공 · {overlay.name}</span>
      <label>불투명도<input type="range" min={0.1} max={1} step={0.05} value={overlay.opacity} onChange={(e) => ov.patch(lv, { opacity: +e.target.value })} /></label>
      <label>회전<input type="range" min={-180} max={180} step={1} value={overlay.rotate} onChange={(e) => ov.patch(lv, { rotate: +e.target.value })} /></label>
      <label>축척<input type="range" min={0.3} max={3} step={0.05} value={overlay.scale} onChange={(e) => ov.patch(lv, { scale: +e.target.value })} /></label>
    </div>
  );
}

function PickedUnit({ twin, floor, selection }: { twin: BuildingTwin; floor: TwinFloor; selection: Selection }) {
  const picked = selection?.lv === floor.lv ? floor.units?.[selection.index] : null;
  if (!picked) return null;
  return (
    <p role="status">선택 호실: {picked.ho ?? "미상"} · {picked.purps ?? "용도 미제공"} · 전용면적 {picked.area_m2 != null ? `${picked.area_m2}㎡(전유부)` : "미제공"}{picked.pub_m2 ? ` · 공용 ${picked.pub_m2}㎡ · 계약 ${Math.round((picked.area_m2 ?? 0) * 100 + picked.pub_m2 * 100) / 100}㎡` : ""}
      {twin.stores_live
        ? picked.store ? ` · 상가정보 ${picked.store.name}${picked.store.ind ? `(${picked.store.ind})` : ""} — 현장 미확인`
          : unitStoreState(picked) === "none" ? " · 상가정보 기록 없음 — 공실 가능, 현장 미확인" : " · 상가정보 대조 불가(호수 없음)"
        : " · 호실별 공실·점포 이력 귀속 미확인"}</p>
  );
}

/**
 * 층 개략 배치도(2026-11-08 · 참고 시안 Case 2 형식) — 칸 **넓이는 공공데이터**, 자리·모양은 개략이다.
 * V-World 외곽선 · 건축물대장 층별개요(층 바닥면적) · 전유부(호실 전용면적) · 공용 = 바닥 − 전용 · 일반건축물은 전용 추정(상업층 전용률) ·
 * 주소 도로(OSM)로 전면 · 층 공실 판정의 색 · 빗금 · 출입구(개략). 3D 트윈의 개략 배치와 같은 칸(`planLayout`)이다.
 * 사용자가 올린 도면은 이 브라우저 안에서만 읽고 서버로 보내지 않는다.
 */
export default function FloorPlan({ twin, floor, overlays }: { twin: BuildingTwin; floor: TwinFloor; overlays?: PlanOverlays }) {
  const m = usePlanModel(twin, floor);
  const own = usePlanOverlays();
  const ov = overlays ?? own;
  const [selection, setSelection] = useState<Selection>(null);
  const outline = useMemo(() => ringArea(m.pts), [m.pts]);
  const { pts, plan, windows, front, live } = m;
  if (pts.length < 3) return <p className="twin3d-note"><span className="value-absent">자료 없음</span> — 외곽선이 없습니다.</p>;
  const { pieces: cells, omitted, areas, frontEdge } = plan;
  const b = boundsOf(pts);
  const big = Math.max(b.w, b.h) || 1;
  const pad = big * 0.2;
  const box = { x: b.minX - pad, y: -b.maxY - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  const { nUnits, lease, stair, evs, laid } = planFacts(cells);
  const vacant = isVacantStatus(floor.status);
  const unitStates = new Set(cells.map((c) => {
    const u = twin.stores_live && c.kind === "unit" ? unitOfPiece(floor, c.ho ?? null, c.area) : undefined;
    return u ? unitStoreState(u) : null;
  }).filter(Boolean));
  const entry = entryText(floor.lv, front?.name ?? null, m.nEv);
  return (
    <div className="twin3d-plan">
      <div className="twin3d-plan-head">
        <b>{floor.label} 개략 배치도</b>
        {nUnits > 0 && <span className="twin3d-tag">호실 크기는 전용면적 비례 · 실측 도면 아님</span>}
        {lease && <span className="twin3d-tag">임대 공간 · 공용 넓이는 대장 기준 · 자리는 개략 · 실측 도면 아님</span>}
      </div>
      {/* 호실 칸은 눌러 고르는 단추라 그림(img) 안에 둘 수 없다(axe nested-interactive) — 칸이 있으면 묶음(group)으로 */}
      <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} role={nUnits > 0 ? "group" : "img"} aria-label={planAria(floor, m)}>
        <PlanDrawing twin={twin} floor={floor} m={m} theta={0} variant="panel" overlay={ov.get(floor.lv)} selection={selection} onSelect={setSelection} box={box} />
      </svg>
      {laid && (
        <p className="twin3d-plan-sum">
          전용 {m2(areas.excl)} {areas.exclEstimated ? <EvidenceBadge kind="추정" /> : <EvidenceBadge kind="실측" />}
          {" + "}공용 {m2(areas.common)} <EvidenceBadge kind={areas.exclEstimated ? "추정" : "계산"} />
          {" = "}층 바닥 {m2(areas.floor)} {areas.floorFromLedger ? <EvidenceBadge kind="실측" /> : <small>(외곽선 넓이 — 대장 층 면적 없음)</small>}
        </p>
      )}
      {!laid && cells.length > 0 && <p className="twin3d-note">대장 상업 전유 호실이 층의 일부라 나머지는 「공용·기타」로 두었습니다(공용으로 단정하지 않음).</p>}
      {laid && (stair || evs.length > 0 || twin.ledger_live) && (
        <p className="twin3d-note">
          {live?.elevators
            ? <>승강기 승용 {live.elevators.passenger} · 비상용 {live.elevators.emergency}대 <EvidenceBadge kind="실측" /> 건축물대장 표제부(실시간) — 자리·크기는 개략. </>
            : <>승강기 — {ledgerNote(twin.ledger_live)}. </>}
          {stair && (areas.stair?.measured
            ? <>계단실 {m2(areas.stair.m2)} <EvidenceBadge kind="실측" /> 층별개요 — 자리는 개략.</>
            : <>계단 — 대장에 이 층 계단실 행이 없어 넓이·자리를 개략으로 그렸습니다(계단 개수는 대장에 없음).</>)}
        </p>
      )}
      {nUnits > 0 && twin.stores_live && <p className="twin3d-note">{storesNote(twin)}{twin.stores_live.n_with_ho > 0 ? " 「기록 없음」은 확인된 공실이 아닙니다(현장 미확인)." : ""}</p>}
      {frontEdge && front && <p className="twin3d-note">전면 {front.name}(OSM · 도로명주소) — {entry}. 출입구 자리·진입 방식은 일반 구조 기준의 개략입니다.</p>}
      {(laid || windows.length > 0) && (
        <p className="twin3d-plan-legend" aria-label="배치도 범례">
          {nUnits > 0 && <span><i className="k-unit" />호실(전용)</span>}
          {unitStates.has("store") && <span><i className="k-store" />상가정보 영업 기록</span>}
          {unitStates.has("none") && <span><i className="k-nostore" />상가정보 기록 없음(공실 가능)</span>}
          {lease && <span><i className="k-lease" />임대 공간(전용 추정)</span>}
          {areas.common > 0 && laid && <span><i className="k-common" />공용(화장실·복도 등)</span>}
          {stair && <span><i className="k-stair" />계단</span>}
          {evs.length > 0 && <span><i className="k-ev" />승강기(대장 대수)</span>}
          {lease && vacant && <span><i data-vac={TWIN_STATUS[floor.status].vac} />{TWIN_STATUS[floor.status].label} 층</span>}
          {frontEdge && <span><i className="k-front" />전면(도로 쪽)</span>}
          {windows.length > 0 && <span><i className="twin3d-plan-key" />창(표현용)</span>}
          {plan.entries.length > 0 && <span><i className="k-entry" />출입구(개략)</span>}
        </p>
      )}
      {!!floor.units?.length && <div className="twin3d-plan-units" role="group" aria-label="호실 선택">{floor.units.map((u, index) => <button type="button" key={index}
        aria-pressed={selection?.lv === floor.lv && selection.index === index} onClick={() => setSelection({ lv: floor.lv, index })}>{u.ho ?? "호수 미상"} · {u.area_m2 != null ? `전용 ${u.area_m2}㎡` : "면적 미제공"}</button>)}</div>}
      <PickedUnit twin={twin} floor={floor} selection={selection} />
      <p className="twin3d-note">
        외곽선 {Math.round(outline).toLocaleString("ko-KR")}㎡(V-World 형상 계산) <EvidenceBadge kind="계산" />
        {floor.area_m2 ? <> · 대장 층 면적 {floor.area_m2.toLocaleString("ko-KR")}㎡ <EvidenceBadge kind="실측" /></> : <> · 대장 층 면적 <span className="value-absent">자료 없음</span></>}
        {" "}· 건물 약 {plan.dims.w.toFixed(1)}m × {plan.dims.h.toFixed(1)}m
      </p>
      {windows.length > 0 && <p className="twin3d-note"><span className="twin3d-plan-key" aria-hidden /> 창 — 3D 외벽과 같은 자리의 표현용 그림입니다(실측 창호 아님).</p>}
      {cells.length === 0 && <p className="twin3d-note">이 층은 전유부 호실 자료가 없어 칸을 나누지 않았습니다(층 바닥면적이 없어 전용 추정도 못 했습니다). 평면도 원천은 없습니다.</p>}
      {omitted > 0 && <p className="twin3d-note">면적이 없는 호실 {omitted}개는 칸에서 뺐습니다.</p>}
      <div className="twin3d-upload">
        <UploadControls ov={ov} lv={floor.lv} note="이 브라우저 안에서만 읽습니다. 서버로 보내지 않습니다." />
      </div>
      <OverlaySliders ov={ov} lv={floor.lv} />
    </div>
  );
}

// ── 가운데 「평면 2D」 ──────────────────────────────────────────────────────────────
export interface PlanViewerApi {
  /** f > 1 확대 · f < 1 축소(가운데 기준) */
  zoom(f: number): void;
  fit(): void;
  save(kind: "svg" | "png"): void;
}

const ZOOM_MAX = 5;
const clampBox = (v: Box, base: Box): Box => {
  const w = Math.min(base.w, Math.max(base.w / ZOOM_MAX, v.w)), h = (w / base.w) * base.h;
  const x = Math.min(base.x + base.w - w, Math.max(base.x, v.x)), y = Math.min(base.y + base.h - h, Math.max(base.y, v.y));
  return { x, y, w, h };
};
const STYLE_PROPS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity", "stroke-linecap", "stroke-linejoin",
  "paint-order", "font-size", "font-weight", "text-anchor", "dominant-baseline", "opacity"];
/** 내보낼 SVG 는 이 페이지 CSS 없이 열린다 — 계산된 모양을 요소마다 인라인으로 옮긴다 */
function inlineStyles(src: Element, dst: Element) {
  if (src instanceof SVGElement && dst instanceof SVGElement) {
    const s = getComputedStyle(src);
    for (const p of STYLE_PROPS) { const v = s.getPropertyValue(p); if (v) dst.style.setProperty(p, v); }
  }
  for (let i = 0; i < src.children.length; i++) if (dst.children[i]) inlineStyles(src.children[i], dst.children[i]);
}
const safeName = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, "_");
const todayText = () => {
  const d = new Date(), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * 가운데 「평면 2D」(2026-12-04 · 시안 「후」) — 같은 배치도를 크게, **도로 쪽이 아래**로 돌려 그린다(전면을 모르면 북쪽 위).
 * 휠 · 두 손가락 · 더블클릭 · ± 단추로 확대(100~500%), 끌어서 이동, 맞춤. SVG · PNG 저장(건물 · 층 · 상태 · 「개략, 실측 도면 아님」 머리글).
 */
export function FloorPlanViewer({ twin, floor, overlays, apiRef, onNotice }: {
  twin: BuildingTwin; floor: TwinFloor; overlays: PlanOverlays;
  apiRef?: React.MutableRefObject<PlanViewerApi | null>;
  onNotice?: (text: string) => void;
}) {
  const m = usePlanModel(twin, floor);
  const [selection, setSelection] = useState<Selection>(null);
  const theta = m.front ? -Math.PI / 2 - Math.atan2(m.front.dir[1], m.front.dir[0]) : 0;
  const base = useMemo<Box>(() => {
    const b = boundsOf(m.pts), big = Math.max(b.w, b.h) || 1, cs = Math.cos(theta), sn = Math.sin(theta);
    const tb = boundsOf(m.pts.map(([x, y]): Point => [x * cs - y * sn, -(x * sn + y * cs)]));
    return { x: tb.minX - big * 0.12, y: tb.minY - big * 0.1, w: tb.w + big * 0.34, h: tb.h + big * 0.44 };
  }, [m.pts, theta]);
  // 층·건물이 바뀌면(기준 상자가 바뀌면) 맞춤으로 돌아간다 — 효과 없이 기준을 함께 들고 있는다
  const [view, setView] = useState<{ base: Box; vb: Box }>({ base, vb: base });
  const vb = view.base === base ? view.vb : base;
  const update = useCallback((fn: (v: Box) => Box) => setView((s) => ({ base, vb: clampBox(fn(s.base === base ? s.vb : base), base) })), [base]);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const put = () => { const r = el.getBoundingClientRect(); setSize({ w: r.width, h: r.height }); };
    put();
    const ro = new ResizeObserver(put);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** 화면 점(cx, cy)이 가리키는 도면 자리를 그대로 두고 f 배 — meet 맞춤(가운데 정렬)이라 여백을 뺀다 */
  const zoomAt = useCallback((f: number, cx?: number, cy?: number) => {
    const r = svgRef.current?.getBoundingClientRect();
    update((v) => {
      const w = Math.min(base.w, Math.max(base.w / ZOOM_MAX, v.w / f)), k = w / v.w;
      if (!r || !r.width || !r.height) return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - v.h * k) / 2, w, h: v.h * k };
      const sc = Math.min(r.width / v.w, r.height / v.h), sc2 = sc / k;
      const ox = (r.width - v.w * sc) / 2, oy = (r.height - v.h * sc) / 2;
      const px = cx !== undefined ? cx - r.left : r.width / 2, py = cy !== undefined ? cy - r.top : r.height / 2;
      const gx = v.x + (px - ox) / sc, gy = v.y + (py - oy) / sc;
      return { x: gx - (px - ox) / sc2, y: gy - (py - oy) / sc2, w, h: v.h * k };
    });
  }, [update, base]);
  const panBy = useCallback((dx: number, dy: number) => {
    const r = svgRef.current?.getBoundingClientRect();
    update((v) => {
      const sc = r && r.width && r.height ? Math.min(r.width / v.w, r.height / v.h) : 1;
      return { ...v, x: v.x - dx / sc, y: v.y - dy / sc };
    });
  }, [update]);
  const fit = useCallback(() => update(() => base), [update, base]);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);
  // 끌기 · 두 손가락 — 4px 넘게 움직여야 끌기로 본다(그 전에는 칸 클릭이 그대로 간다)
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const pinch = useRef<number | null>(null);
  const swallow = useRef(false);
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    swallow.current = false;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 1) drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    else {
      const [a, c] = [...ptrs.current.values()];
      pinch.current = Math.hypot(a.x - c.x, a.y - c.y);
      drag.current = null;
    }
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const prev = ptrs.current.get(e.pointerId);
    if (!prev) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size >= 2 && pinch.current) {
      const [a, c] = [...ptrs.current.values()];
      const d = Math.hypot(a.x - c.x, a.y - c.y);
      if (d > 0) zoomAt(d / pinch.current, (a.x + c.x) / 2, (a.y + c.y) / 2);
      pinch.current = d;
      swallow.current = true;
      return;
    }
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    if (!g.moved) {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
      g.moved = true;
      swallow.current = true;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 이미 놓은 포인터 */ }
    }
    panBy(e.clientX - prev.x, e.clientY - prev.y);
  };
  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size < 2) pinch.current = null;
    if (drag.current?.id === e.pointerId) drag.current = null;
  };

  const name = twin.name ?? "건물";
  const meta = TWIN_STATUS[floor.status];
  const save = (kind: "svg" | "png") => {
    const src = svgRef.current;
    if (!src) return;
    const ns = "http://www.w3.org/2000/svg";
    const W = 1600, HEAD = 116, FOOT = 56, H = Math.round((W * base.h) / base.w), TOTAL = HEAD + H + FOOT;
    const plan = src.cloneNode(true) as SVGSVGElement;
    inlineStyles(src, plan);
    plan.querySelectorAll("image").forEach((n) => n.remove());   // 올린 도면은 이 브라우저 것 — 파일에 넣지 않는다
    ["role", "aria-label", "class", "style"].forEach((a) => plan.removeAttribute(a));
    plan.setAttribute("viewBox", `${base.x} ${base.y} ${base.w} ${base.h}`);
    Object.entries({ x: 0, y: HEAD, width: W, height: H }).forEach(([k, v]) => plan.setAttribute(k, String(v)));
    const doc = document.createElementNS(ns, "svg");
    doc.setAttribute("xmlns", ns);
    doc.setAttribute("width", String(W));
    doc.setAttribute("height", String(TOTAL));
    doc.setAttribute("viewBox", `0 0 ${W} ${TOTAL}`);
    doc.setAttribute("font-family", "Pretendard, -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif");
    const el = (tag: string, attrs: Record<string, string | number>, text?: string) => {
      const n = document.createElementNS(ns, tag);
      Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, String(v)));
      if (text) n.textContent = text;
      return n;
    };
    const day = todayText();
    const pxPerM = W / base.w, barM = scaleBarMeters(pxPerM, 220);
    doc.append(
      el("rect", { width: W, height: TOTAL, fill: "#FFFFFF" }),
      el("text", { x: 40, y: 56, "font-size": 30, "font-weight": 800, fill: "#191F28" }, `${name} ${floor.label} 개략 배치도`),
      el("text", { x: 40, y: 92, "font-size": 17, fill: "#4E5968" },
        `${[twin.road_addr, meta.label].filter(Boolean).join(" · ")} · 개략, 실측 도면 아님 · 출입구·자리는 개략 · ${day} PlaceOS 트윈`),
      plan,
      ...(barM == null ? [] : [
        el("line", { x1: 40, y1: HEAD + H + 28, x2: 40 + barM * pxPerM, y2: HEAD + H + 28, stroke: "#191F28", "stroke-width": 3 }),
        el("text", { x: 50 + barM * pxPerM, y: HEAD + H + 34, "font-size": 16, fill: "#191F28" }, meterText(barM)),
      ]),
      el("text", { x: W - 40, y: HEAD + H + 34, "font-size": 15, fill: "#4E5968", "text-anchor": "end" },
        `${m.front ? `도로(${m.front.name}) 쪽이 아래 · ` : "위쪽이 북 · "}넓이는 대장 기준 · 자리·모양은 개략`),
    );
    const xml = new XMLSerializer().serializeToString(doc);
    const file = `PlaceOS_${safeName(name)}_${floor.label}_개략배치도`;
    if (kind === "svg") {
      download(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }), `${file}.svg`);
      onNotice?.("평면을 SVG 로 저장했습니다. 머리글에 건물 · 층 · 「개략, 실측 도면 아님」이 들어갑니다.");
      return;
    }
    const fail = () => onNotice?.("이 기기에서는 PNG 를 만들지 못했습니다. SVG 로 저장해 보세요.");
    const img = new Image();
    img.onload = () => {
      const k = 1.5, cv = document.createElement("canvas");
      cv.width = W * k;
      cv.height = TOTAL * k;
      const ctx = cv.getContext("2d");
      if (!ctx) { fail(); return; }
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      cv.toBlob((blob) => {
        if (!blob) { fail(); return; }
        download(blob, `${file}.png`);
        onNotice?.("평면을 PNG 로 저장했습니다.");
      }, "image/png");
    };
    img.onerror = fail;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  };
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  useEffect(() => {
    if (!apiRef) return;
    apiRef.current = { zoom: (f) => zoomAt(f), fit, save: (k) => saveRef.current(k) };
    return () => { apiRef.current = null; };
  }, [apiRef, zoomAt, fit]);

  if (m.pts.length < 3) return <p className="twin3d-note"><span className="value-absent">자료 없음</span> — 외곽선이 없습니다.</p>;
  const facts = planFacts(m.plan.pieces);
  const pct = Math.round((base.w / vb.w) * 100);
  const sc = size.w && size.h ? Math.min(size.w / vb.w, size.h / vb.h) : 0;
  // 가로 400px 아래(태블릿 세로 등)면 위 줄에 축척과 확대 단추가 같이 안 들어간다 — 축척은 아래 왼쪽(휴대폰과 같게 · CSS `is-narrow`), 방위 표시 자리는 비운다
  const narrow = size.w > 0 && size.w < 400;
  const barM = scaleBarMeters(sc, narrow ? Math.min(120, size.w - 60) : 120);
  const title = `${floor.label} 개략 배치도${facts.lease ? " · 임대 공간과 공용" : facts.nUnits ? ` · 호실 ${facts.nUnits}개` : ""}${m.windows.length ? ` · 창 ${m.windows.length}개(표현용)` : ""}${m.front ? ` · 전면 ${m.front.name}` : ""}`;
  return (
    <div className={narrow ? "twin3d-p2 is-narrow" : "twin3d-p2"}>
      <div className="twin3d-p2-head">
        <h3>{title}</h3>
        <p>
          {facts.lease ? "임대 공간·공용 넓이는 대장 기준이고 자리는 개략입니다. 실측 도면이 아닙니다." : facts.nUnits ? "호실 크기는 전용면적 비례이고 자리는 개략입니다. 실측 도면이 아닙니다." : "실측 도면이 아닙니다."}
          {facts.lease && !facts.nUnits ? " 호실 자료가 없어 칸을 나누지 않았습니다." : ""}
          {m.plan.pieces.length === 0 ? " 이 층은 전유부 호실 자료도 층 바닥면적도 없어 칸을 나누지 않았습니다." : ""}
          {m.plan.entries.length > 0 ? " 출입구는 일반 구조(1층은 도로 쪽 가운데, 위층은 계단·승강기 홀 앞) 기준이라 현장 확인이 필요합니다." : ""}
          {m.front ? "" : " 주소 도로를 못 찾아 위쪽을 북으로 그렸습니다."}
        </p>
      </div>
      <div className="twin3d-p2-stage">
        <svg ref={svgRef} className="twin3d-p2-svg" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role={facts.nUnits > 0 ? "group" : "img"} aria-label={planAria(floor, m)}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          onClickCapture={(e) => { if (swallow.current) { e.stopPropagation(); swallow.current = false; } }}
          onDoubleClick={(e) => zoomAt(1.6, e.clientX, e.clientY)}>
          <PlanDrawing twin={twin} floor={floor} m={m} theta={theta} variant="viewer" overlay={overlays.get(floor.lv)} selection={selection} onSelect={setSelection} box={base} />
        </svg>
        {barM != null && (
          <div className="twin3d-p2-scale" aria-hidden><i style={{ width: `${Math.round(barM * sc)}px` }} /><span>{meterText(barM)}</span></div>
        )}
        <span className="twin3d-p2-north" aria-hidden title="바늘이 가리키는 쪽이 북입니다" style={{ transform: `rotate(${((-theta * 180) / Math.PI).toFixed(1)}deg)` }}><i>N</i></span>
        <div className="twin3d-p2-zoom" role="group" aria-label="평면 확대 · 축소">
          <button type="button" aria-label="평면 축소" title="축소 (−)" aria-disabled={pct <= 100} onClick={() => zoomAt(1 / 1.4)}>−</button>
          <output aria-live="polite">{pct}%</output>
          <button type="button" aria-label="평면 확대" title="확대 (+)" aria-disabled={pct >= ZOOM_MAX * 100} onClick={() => zoomAt(1.4)}>+</button>
          <button type="button" title="맞춤 (R)" onClick={fit}>맞춤</button>
        </div>
        <p className="twin3d-p2-tip">끌어서 이동 · 휠·두 손가락으로 확대</p>
      </div>
      <div className="twin3d-p2-actions">
        <button type="button" className="twin3d-btn" onClick={() => save("svg")}>SVG 저장</button>
        <button type="button" className="twin3d-btn" onClick={() => save("png")}>PNG 저장</button>
        <UploadControls ov={overlays} lv={floor.lv} note="올린 도면은 이 브라우저 안에서만 읽습니다." />
      </div>
      <OverlaySliders ov={overlays} lv={floor.lv} />
      <PickedUnit twin={twin} floor={floor} selection={selection} />
    </div>
  );
}
