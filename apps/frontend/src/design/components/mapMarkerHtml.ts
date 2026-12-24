const RING = 2;

/**
 * 지도 위 공실 점의 HTML. 네이버 SDK `icon.content` 에 그대로 넣는다.
 * 채움 + 테두리 + 흰 둘레 — 연두만으로는 공원 · 2호선에 묻히므로 테두리가 점을 세운다(확정 먹색 실선 · 추정 올리브색 점선).
 */
export function vacancyDotHTML({ fill, line, dashed = false }: { fill: string; line: string; dashed?: boolean }, size = 13, hot = false): string {
  // hot = 목록에서 이 건물에 마우스를 올린 상태(지도↔목록 호버 동기화, 2026-09-13).
  // **크기를 키우지 않는다** — 점이 커지면 이웃 점을 덮어 주변 밀도가 달라 보인다.
  // 대신 둘레에 먹색 고리를 하나 더 두른다(그림자라 점의 크기 · 위치는 그대로다).
  // → design/references/INDEX.md §2-3(Zillow·Redfin 호버 동기화)
  const shadow = hot
    ? `0 0 0 2px #fff,0 0 0 4.5px ${line},0 2px 8px 4px rgba(0,0,0,.3)`
    : "0 0 0 1px rgba(255,255,255,.9),0 1px 3px 1px rgba(0,0,0,.28)";
  return (
    `<div style="width:${size}px;height:${size}px;border-radius:50%;`
    + `background:${fill};border:${RING}px ${dashed ? "dashed" : "solid"} ${line};`
    + `box-shadow:${shadow}"></div>`
  );
}

/** 점의 앵커 오프셋 — 테두리를 포함한 중심. SDK 의 `icon.anchor` 에 쓴다. */
export const vacancyDotAnchor = (size = 13) => size / 2 + RING;

/** HTML 문자열에 사용자·데이터 문자열을 넣기 전에 반드시 거친다(건물명에 `<` 가 온다). */
export function escapeHTML(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

/**
 * 지도 위 **라벨 칩** — 금액·업종처럼 "값을 글자로 말해야 하는" 마커(2026-09-13).
 *
 * 공실 점은 생김새가 곧 값이라 글자가 없어도 되지만, 임대시세·입점 자리는 **숫자가 답**이다.
 * 색 칸으로 칠하면 "진한 곳이 비싸다"만 남고 "얼마냐"가 사라진다(종전 임대 격자가 그랬다).
 * 호갱노노·직방이 지도 위에 가격 말풍선을 거는 것과 같은 자리다.
 *
 * - `color` 는 칩 테두리·꼬리 색이다. 트랙 색이나 공실 색을 그대로 넘긴다(여기서 짓지 않는다).
 * - `active`(선택) 는 칩을 색으로 채운다. `hot`(호버) 은 잉크 테두리만 올린다 —
 *   선택은 상태고 호버는 순간이라 같은 모양이면 둘이 구별되지 않는다(MapShell R1 과 같은 규칙).
 * - `dashed` 는 추정(probable) 표시다. 확정과 같은 모양으로 그리면 추정이 실측처럼 읽힌다.
 */
export function mapLabelHTML({ text, sub, color, active = false, hot = false, dashed = false }: {
  text: string; sub?: string; color: string; active?: boolean; hot?: boolean; dashed?: boolean;
}): string {
  const bg = active ? color : "#fff";
  const fg = active ? "#fff" : "#17231F";
  const border = hot ? "#17231F" : color;
  const subColor = active ? "rgba(255,255,255,.85)" : "#56625C";
  return (
    `<div style="position:relative;transform:translate(-50%,-100%);display:inline-flex;flex-direction:column;align-items:center;`
    + `font-family:var(--font-sans);cursor:pointer;white-space:nowrap">`
    + `<div style="display:flex;align-items:baseline;gap:4px;padding:3px 7px;border-radius:8px;background:${bg};color:${fg};`
    + `border:${hot ? 2 : 1.5}px ${dashed ? "dashed" : "solid"} ${border};`
    + `box-shadow:0 1px 4px rgba(23,35,31,.28);font-size:var(--fs-caption);font-weight:700;line-height:var(--lh-caption);font-variant-numeric:tabular-nums">`
    + `${escapeHTML(text)}${sub ? `<span style="font-size:var(--fs-caption);font-weight:600;color:${subColor}">${escapeHTML(sub)}</span>` : ""}</div>`
    + `<div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${border};margin-top:-1px"></div>`
    + `</div>`
  );
}

/** 칩이 설 자리가 없을 때 대신 세우는 점(2026-12-24) — 같은 색이고, 마우스를 올리면 칩에 적힐 글이 나온다 */
export function mapDotHTML({ text, sub, color }: { text: string; sub?: string; color: string }): string {
  return `<div title="${escapeHTML(sub ? `${text} · ${sub}` : text)}" style="transform:translate(-50%,-50%);padding:5px;cursor:pointer">`
    + `<div style="width:11px;height:11px;border-radius:50%;background:${color};border:2px solid #fff;box-sizing:border-box;box-shadow:0 1px 3px rgba(23,35,31,.45)"></div></div>`;
}

/** 칩 상자의 어림 크기(px) — 겹치는지 볼 때만 쓴다. 글자를 그려 재지 않고 한글 12, 그 밖 7.4 로 센다 */
export function mapLabelSize(text: string, sub = ""): [number, number] {
  const w = [...text + sub].reduce((a, ch) => a + (ch > "\u1100" ? 12 : 7.4), sub ? 4 : 0);
  return [w + 17, 32];
}

/** 만원 단위 금액을 지도 칩 길이로 줄인다 — 12,345 → "1.2억", 740 → "740만". */
export function shortManwon(v: number): string {
  if (v >= 10000) {
    const eok = v / 10000;
    return `${eok >= 10 ? Math.round(eok) : Number(eok.toFixed(1))}억`;
  }
  return `${Math.round(v).toLocaleString("ko-KR")}만`;
}
