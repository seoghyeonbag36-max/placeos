/**
 * 「3D 트윈으로 보기」 창의 이름표 — 글과 자리 잡기. 두 장면(새 엔진 `SceneTwin.ts` · 종전 `TwinScene.ts`)이 같이 쓴다(2026-12-24).
 *
 * 어느 쪽으로 그리든 같은 층에 같은 글이 붙어야 한다. three 를 쓰지 않는다 — 화면 좌표(px)는 장면이 계산해 넘긴다.
 * 넓이는 대장, 전용은 전유부 합(실측) 또는 추정(「약」), 칸의 자리는 개략이다(`planLayout`).
 */
import type { TwinFloor } from "@/lib/api";
import { settleRows } from "@/lib/labelRows";
import { areaSummary, isVacantStatus, nudgeTags, planLayout, ringArea, TWIN_STATUS, unitKey, type PlanPiece, type Point, type ScreenRect } from "@/lib/twinGeometry";
import { vacBackground, VAC_LOOK, type VacKey } from "@/lib/vacancyLook";

const PY = 3.305785;
/** 이보다 좁은 화면은 층 라벨을 「층 이름」만(상태는 색 점과 aria-label) */
export const COMPACT_W = 520;

export type PlanLayout = ReturnType<typeof planLayout>;
type AreaUnit = "m2" | "py";
const areaFormat = (unit: AreaUnit) => (m2: number) => (unit === "py"
  ? `${(m2 / PY).toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}평`
  : `${m2.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}㎡`);

/** 라벨 앞 네모(::before) — 범례 견본과 같은 채움 · 빗금 · 윤곽. `data-look` 은 이미지 저장이 읽는다 */
export function markDot(tag: HTMLElement, vac: VacKey): void {
  tag.dataset.look = vac;
  tag.style.setProperty("--dot", vacBackground(VAC_LOOK[vac]));
  tag.style.setProperty("--dot-line", VAC_LOOK[vac].line);
  tag.style.setProperty("--dot-style", VAC_LOOK[vac].dashed ? "dashed" : "solid");
}

const exclMemo = new WeakMap<TwinFloor, Map<string, string | null>>();
/** 층의 전용 — 전유부 합(실측) 또는 추정(「약」). 자료가 없으면 null. 장면이 매 프레임 부르므로 단위 · 길이마다 한 번만 센다 */
function exclText(fl: TwinFloor, unit: AreaUnit, short: boolean): string | null {
  let memo = exclMemo.get(fl);
  if (!memo) exclMemo.set(fl, (memo = new Map()));
  const key = `${unit}|${short}`, had = memo.get(key);
  if (had !== undefined) return had;
  const s = areaSummary(fl.units), est = !(s.n > 0 && s.excl > 0), v = est ? fl.excl_est?.m2 ?? 0 : s.excl;
  const text = v > 0 ? `${short ? "" : "전용 "}${est ? "약 " : ""}${areaFormat(unit)(Math.round(v))}` : null;
  memo.set(key, text);
  return text;
}
/** 층 라벨 — 「4F · 공실확정」(층 분리는 「· 전용 약 129㎡」를 붙인다). 좁은 화면은 층 이름(+ 전용)만 */
export function floorLabel(fl: TwinFloor, unit: AreaUnit, split: boolean, compact: boolean): string {
  const ex = split ? exclText(fl, unit, compact) : null;
  if (compact) return ex ? `${fl.label} · ${ex}` : fl.label;
  return `${fl.label} · ${TWIN_STATUS[fl.status].label}${ex ? ` · ${ex}` : ""}`;
}

// ── 층 라벨의 자리 ────────────────────────────────────────────────────────
/** `ctl` 은 화면 도구(단추 · 범례) — 라벨이 그 왼쪽으로 한 번 비켜 본다 */
export interface ScreenBox extends ScreenRect { ctl: boolean }
/** 라벨이 피해 갈 화면 도구의 상자(`el` 기준 px). 숨은 것은 뺀다 */
export function obstacleBoxes(el: HTMLElement, obstacles: readonly Element[]): ScreenBox[] {
  if (!obstacles.length) return [];
  const cr = el.getBoundingClientRect(), out: ScreenBox[] = [];
  for (const o of obstacles) {
    if ((o as HTMLElement).hidden || !o.isConnected || !o.getClientRects().length) continue;
    const r = o.getBoundingClientRect();
    if (r.width && r.height) out.push({ l: r.left - cr.left, t: r.top - cr.top, r: r.right - cr.left, b: r.bottom - cr.top, ctl: true });
  }
  return out;
}
/** 층 라벨 하나 — `w` · `h` 는 글이 바뀔 때 0 으로 두면 다음에 다시 잰다 */
export interface FloorTag { el: HTMLElement; w: number; h: number }
/** `right` · `left` 는 그 층 외곽선의 화면상 양 끝 바깥, `y` 는 층 가운데, `rank` 는 고른 층 3 · 빈 층 2 · 나머지 1 */
export interface FloorTagAt { tag: FloorTag; lv: number; right: number; left: number; y: number; rank: number }

/**
 * 층 라벨을 건물 오른쪽에 놓는다 — 건물을 덮지 않고, 중요한 라벨부터 자리를 잡는다. 자리가 없으면 숨긴다.
 * 위에서 내려다보면 한 층이 라벨보다 낮다 — 위아래로 조금씩 벌려 다 보이고, 그래도 좁으면 고른 층 · 빈 층부터 남긴다.
 * 화면 도구에 걸리면 그 도구 왼쪽으로, 고른 층은 건물 왼쪽으로라도 단다. 잡은 자리(도구 포함)를 돌려준다.
 */
export function settleFloorTags(list: readonly FloorTagAt[], tools: readonly ScreenBox[], W: number, H: number): ScreenBox[] {
  const placed = [...tools];
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  for (const { tag } of list) if (!tag.w) { tag.el.hidden = false; tag.w = tag.el.offsetWidth; tag.h = tag.el.offsetHeight; }
  const rows = settleRows(list, Math.max(0, ...list.map((c) => c.tag.h)) + 3);
  for (const { c, row } of list.map((c, i) => ({ c, row: rows[i] })).sort((p, q) => q.c.rank - p.c.rank || q.c.lv - p.c.lv)) {
    const { tag } = c, t = tag.el;
    if (row === null) { t.hidden = true; continue; }
    const { w, h } = tag, y = clamp(row - h / 2, 4, Math.max(4, H - h - 4));
    const fit = (x: number) => clamp(x, 4, Math.max(4, W - w - 4));
    const hitAt = (x: number) => placed.find((p) => x < p.r + 3 && x + w + 3 > p.l && y < p.b + 2 && y + h + 2 > p.t);
    let x = fit(c.right), hit = hitAt(x);
    // 화면 도구에 걸리면 그 도구 왼쪽으로 한 번 비켜 본다(층 높이는 그대로라 어느 층인지 헷갈리지 않는다)
    if (hit?.ctl) { const x1 = hit.l - w - 4; if (x1 >= 4 && !hitAt(x1)) { x = x1; hit = undefined; } }
    // 고른 층은 건물 왼쪽에라도 단다
    if (hit && c.rank === 3) { const x2 = fit(c.left - w); if (!hitAt(x2)) { x = x2; hit = undefined; } }
    if (hit) { if (!t.hidden) t.hidden = true; continue; }
    placed.push({ l: x, t: y, r: x + w, b: y + h, ctl: false });
    if (t.hidden) t.hidden = false;
    t.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
  return placed;
}

// ── 층 안(개략 배치)의 글 ─────────────────────────────────────────────────
/** 층 안 라벨 하나 — `at` 은 외곽선과 같은 자리(m · 동, 북), `up` 은 바닥에서의 높이, `cy` 는 글상자에서 그 점에 닿는 곳(0 위 · 1 아래) */
export interface PlanLabel { full: string; short: string; cls: string; opt: boolean; at: Point; up: number; cy: number; vac?: VacKey }
export interface PlanLabelInput {
  unit: AreaUnit;
  /** 벽을 자른 높이(m) — 승강기 이름은 그 위에 띄운다 */
  cut: number;
  /** 층 바닥 넓이(대장)가 없을 때 쓸 외곽선 넓이 */
  plate: number;
  /** 건물 가운데 */
  mid: Point;
  /** 주소 도로 쪽 앞면. 모르면 null — 전면을 지어내지 않는다 */
  front: { name: string; dir: Point; edge: Point } | null;
}

/** 순서가 자리를 잡는 순서다 — 전면 · 출입구(바닥 자리를 가리키는 화살표) → 넓이 · 호실 → 공용 · 계단 · 승강기 */
export function planLabels(fl: TwinFloor, lay: PlanLayout, { unit, cut, plate, mid, front }: PlanLabelInput): PlanLabel[] {
  const out: PlanLabel[] = [], { pieces, areas, entries } = lay, UNIT = "twin3d-unit-label", fmt = areaFormat(unit);
  const put = (full: string, short: string, cls: string, at: Point, up: number, more: Partial<PlanLabel> = {}) =>
    out.push({ full, short, cls, at, up, opt: false, cy: 1, ...more });
  const biggest = (kind: PlanPiece["kind"]) => pieces.filter((p) => p.kind === kind)
    .reduce<PlanPiece | null>((a, c) => (!a || ringArea(c.poly) > ringArea(a.poly) ? c : a), null);
  const vacant = isVacantStatus(fl.status);
  if (!pieces.length) {
    // 전유부도 전용 추정도 없는 층 — 칸을 지어내지 않는다
    put(`전용면적 자료 없음 · 층 바닥 ${fl.area_m2 != null ? fmt(fl.area_m2) : "자료 없음"}`, "전용면적 자료 없음", `${UNIT} is-empty`, mid, 0.8);
  }
  // 임대 공간(일반건축물) · 공용 — 넓이는 대장(층 바닥) · 전용은 추정 · 자리는 개략
  const lease = biggest("lease"), common = biggest("common");
  if (lease) {
    const ex = fmt(Math.round(areas.excl)), empty = vacant ? " · 공실" : "";
    put(`임대 공간${empty} · 전용 약 ${ex}(추정)`, `임대${empty} · ${ex}`, `${UNIT} is-lease`, lease.at, 0.4, { vac: TWIN_STATUS[fl.status].vac });
  }
  if (common && areas.common > 0) {
    const c = fmt(Math.round(areas.common)), about = areas.exclEstimated ? "약 " : "";
    put(`공용 ${about}${c}${areas.stair || areas.elevators ? " · 화장실·복도 등" : ""}`, `공용 ${c}`, `${UNIT} is-common`, common.at, 0.4);
  }
  // 계단 · 승강기 — 승강기 대수는 대장(실측), 계단실 넓이는 층별개요 행이 있을 때만 실측, 자리는 개략
  const stair = biggest("stair"), ev = pieces.find((p) => p.kind === "ev");
  if (stair) put(areas.stair?.measured ? `계단 · 계단실 ${fmt(Math.round(areas.stair.m2))}(대장)` : "계단", "계단", `${UNIT} is-common`, stair.at, 2, { opt: true });
  if (ev) put(`승강기 ${areas.elevators}대(대장)`, "EV", `${UNIT} is-ev`, ev.at, cut + 1.3, { opt: true });
  // 전유부 호실 — 많거나(24 초과) 층 일부의 작은 블록이면 한 장으로 묶는다(호실별 목록은 오른쪽 패널 · 2D 배치도)
  const units = pieces.filter((p) => p.kind === "unit");
  const byHo = new Map(units.map((p) => [unitKey(p), p.area]));   // 한 호실이 두 줄에 걸치면 조각이 둘이다
  const unitSum = [...byHo.values()].reduce((t, v) => t + v, 0);
  if (units.length > 24 || (units.length > 1 && unitSum / (fl.area_m2 ?? plate) < 0.15)) {
    const mean = (i: 0 | 1) => units.reduce((t, p) => t + p.at[i], 0) / units.length;
    put(`전유부 ${byHo.size}호실 · 전용 ${fmt(unitSum)}`, `${byHo.size}호실`, UNIT, [mean(0), mean(1)], 0.5);
  } else {
    // 조각이 둘이면 큰 조각에만 라벨 하나 — 같은 라벨 두 개가 자리를 먹어 다른 호실 라벨이 숨지 않게
    const whole = units.reduce((m, p) => {
      const k = unitKey(p), q = m.get(k);
      return !q || ringArea(p.poly) > ringArea(q.poly) ? m.set(k, p) : m;
    }, new Map<string, PlanPiece>());
    [...whole.values()].forEach((p, i) => {
      const ho = p.ho ? (/호$/.test(p.ho) ? p.ho : `${p.ho}호`) : "호수 미상";
      put(`${ho} · 전용 ${fmt(p.area)}`, ho, UNIT, p.at, 0.5 + (i % 2 ? 1.4 : 0), { opt: true });
    });
  }
  // 출입구(개략) — 1층 주 출입구는 전면 도로에서, 그 밖의 층은 공용 블록(계단·승강기 홀)에서 임대 공간으로
  for (const e of entries) {
    const off = (m: number): Point => [e.at[0] + e.dir[0] * m, e.at[1] + e.dir[1] * m];
    if (e.kind === "main") {
      put(`→ 주 출입구 · 전면 ${front?.name ?? "도로"}에서 바로 진입`, "→ 주 출입구", `${UNIT} is-entry`, off(-2.2), 0.6);
    } else {
      const how = fl.lv > 1 ? (areas.elevators ? "계단·승강기 홀에서 진입" : "계단 홀에서 진입") : "공용 계단에서 진입";
      put(`→ 출입문 · ${how}`, "→ 출입문", `${UNIT} is-entry`, off(3.4), 0.6);
    }
  }
  if (front && !entries.some((e) => e.kind === "main")) {
    put(`▼ 전면 · ${front.name}`, "▼ 전면", "twin3d-front-label", [front.edge[0] + front.dir[0] * 1.8, front.edge[1] + front.dir[1] * 1.8], 0.3, { cy: 0.5 });
  }
  const rank = ({ cls }: PlanLabel) => (/front|is-entry/.test(cls) ? 0 : /is-common|is-ev/.test(cls) ? 2 : 1);
  return out.sort((a, b) => rank(a) - rank(b));
}

export function planNode({ full, short, cls, opt, vac }: PlanLabel): HTMLDivElement {
  const t = document.createElement("div");
  t.className = cls;
  t.textContent = full;
  t.dataset.full = full;
  t.dataset.short = short;
  if (opt) t.dataset.opt = "1";
  if (vac) markDot(t, vac);
  return t;
}

// ── 층 안 라벨의 자리 ─────────────────────────────────────────────────────
/** 글마다 잰 크기와 지금 비킨 거리를 들고 다닌다. `off` 는 자리가 없어 숨김 */
export interface LooseTag { sizes?: Map<string, { w: number; h: number }>; dx: number; dy: number; off?: boolean }
/** `x` · `y` 는 가리킬 점(px), `cx` · `cy` 는 글상자에서 그 점에 닿는 곳(0~1) */
export interface LooseTagAt { tag: LooseTag; el: HTMLElement; x: number; y: number; cx: number; cy: number }

/** 글 하나의 크기(px) — 글마다 처음 한 번만 DOM 에서 잰다(잴 때만 글을 잠깐 바꾼다) */
function sizeOf(tag: LooseTag, el: HTMLElement, text: string) {
  const sizes = (tag.sizes ??= new Map());
  const memo = sizes.get(text);
  if (memo) return memo;
  if (!el.offsetWidth) return { w: 0, h: 0 };   // 아직 안 그려짐 — 글을 바꿔 가며 재지 않는다
  const cur = el.textContent;
  el.textContent = text;
  const s = { w: el.offsetWidth, h: el.offsetHeight };
  el.textContent = cur;
  if (s.w) sizes.set(text, s);
  return s;
}

/**
 * 층 안 라벨을 순서대로 놓는다 — 서로 · 층 라벨 · 화면 도구(`taken`)와 겹치면 위아래(높은 건물은 옆)로 비킨다(nudgeTags).
 * 긴 글로 자리가 없으면 짧은 글(좁은 화면은 처음부터 짧은 글)로, 그래도 없으면 계단 · 승강기 · 호실(`data-opt`)은 숨기고
 * 전면 · 출입구 · 넓이 · 공용은 겹친 채 둔다. 비킨 거리는 `translate` 에 둔다 — 자리(transform)는 장면이 쓴다.
 */
export function settlePlanTags(items: readonly LooseTagAt[], taken: ScreenRect[], compact: boolean): void {
  type Pick = { text: string; r: ScreenRect; dx: number; dy: number };
  const clash = (r: ScreenRect) => taken.some((q) => r.l < q.r && r.r > q.l && r.t < q.b && r.b > q.t);
  for (const { tag, el, x, y, cx, cy } of items) {
    const full = el.dataset.full ?? "", short = el.dataset.short || full;
    let first: Pick | null = null, fit: Pick | null = null;
    for (const text of compact || short === full ? [short] : [full, short]) {
      const { w, h } = sizeOf(tag, el, text);
      if (!w) continue;
      const b = { l: x - cx * w, t: y - cy * h, w, h };
      const [m] = nudgeTags([b], taken), dx = Math.round(m.dx), dy = Math.round(m.dy);
      const c: Pick = { text, r: { l: b.l + dx, t: b.t + dy, r: b.l + dx + w, b: b.t + dy + h }, dx, dy };
      first ??= c;
      if (!clash(c.r)) { fit = c; break; }
    }
    if (!first) continue;   // 아직 크기를 못 잼(붙기 전)
    const use = fit ?? first, hide = !fit && el.dataset.opt === "1";
    if (!hide) taken.push(use.r);
    if (el.textContent !== use.text) el.textContent = use.text;
    if (hide !== !!tag.off) { tag.off = hide; el.style.visibility = hide ? "hidden" : ""; }
    if (use.dx !== tag.dx || use.dy !== tag.dy) {
      tag.dx = use.dx; tag.dy = use.dy;
      el.style.translate = use.dx || use.dy ? `${use.dx}px ${use.dy}px` : "";
    }
  }
}
