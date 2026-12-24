/**
 * 「이미지 저장」 — 지금 3D 그림 + 그 위 이름표(DOM) + 아래 근거 · 출처 줄 + 범례를 한 장으로 만든다.
 * 두 장면(새 엔진 `SceneTwin.ts` · 종전 `TwinScene.ts`)이 같이 쓴다(2026-12-24). three 를 쓰지 않는다.
 */
import { drawVacSwatch, VAC_LOOK, type VacKey } from "@/lib/vacancyLook";

export interface TwinSnapshotOptions {
  /** 그림 아래에 적을 줄 — 첫 줄은 굵게(건물 이름) */
  footer: string[];
  legend: { color: string; text: string; vac?: VacKey }[];
}

const FONT = '"Pretendard", -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
const LABELS = ".twin3d-label, .twin3d-unit-label, .twin3d-front-label, .twin3d-road-label";

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** 글이 폭을 넘으면 낱말 사이에서 줄을 나눈다 — 좁은 화면(휴대폰)에서 출처가 잘려 나가지 않게 */
function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) { out.push(line); line = word; } else line = next;
  }
  return line ? [...out, line] : out;
}

/**
 * `src` 는 방금 그린 3D 그림판, `el` 은 그것을 단 자리, `labels` 는 이름표 층이다. 못 만들면 null.
 * WebGL 그림판은 화면에 나간 뒤 비워질 수 있다 — 그린 바로 그 순서(같은 프레임) 안에서 부른다.
 */
export function composeSnapshot(el: HTMLElement, src: HTMLCanvasElement, labels: HTMLElement, { footer, legend }: TwinSnapshotOptions): string | null {
  const W = src.width, H = src.height, pr = W / (el.clientWidth || 1);
  const c = document.createElement("canvas"), g = c.getContext("2d");
  if (!g) return null;
  const pad = 14 * pr, room = W - pad * 2;
  const rows = footer.flatMap((text, i) => {
    const font = `${i === 0 ? 700 : 500} ${(i === 0 ? 14 : 12) * pr}px ${FONT}`;
    g.font = font;
    return wrap(g, text, room).map((t) => ({ t, font, color: i === 0 ? "#191f28" : "#4e5968" }));
  });
  // 범례도 폭을 넘으면 다음 줄로
  const legendFont = `500 ${12 * pr}px ${FONT}`;
  g.font = legendFont;
  let lx = pad, lrow = 0;
  const keys = legend.map((it) => {
    const w = 15 * pr + g.measureText(it.text).width;
    if (lx > pad && lx + w > W - pad) { lx = pad; lrow += 1; }
    const at = { it, x: lx, row: lrow };
    lx += w + 14 * pr;
    return at;
  });
  const footH = Math.round((22 + rows.length * 20 + (legend.length ? 26 + lrow * 20 : 0)) * pr);
  c.width = W; c.height = H + footH;
  g.drawImage(src, 0, 0);

  const cr = el.getBoundingClientRect();
  for (const t of labels.querySelectorAll<HTMLElement>(LABELS)) {
    if (t.hidden || t.style.display === "none" || t.style.visibility === "hidden" || !t.getClientRects().length) continue;
    const r = t.getBoundingClientRect();
    if (r.right < cr.left || r.left > cr.right || r.bottom < cr.top || r.top > cr.bottom) continue;
    const cs = getComputedStyle(t), x = (r.left - cr.left) * pr, y = (r.top - cr.top) * pr, w = r.width * pr, h = r.height * pr;
    roundRect(g, x, y, w, h, Math.min(parseFloat(cs.borderTopLeftRadius) || 6, r.height / 2) * pr);
    g.fillStyle = cs.backgroundColor; g.fill();
    if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none") { g.lineWidth = parseFloat(cs.borderTopWidth) * pr; g.strokeStyle = cs.borderTopColor; g.stroke(); }
    if (t.classList.contains("twin3d-label") || t.classList.contains("is-lease")) {
      drawVacSwatch(g, VAC_LOOK[(t.dataset.look ?? "unknown") as VacKey], x + 6 * pr, y + (h - 9 * pr) / 2, 9 * pr);
    }
    const node = [...t.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue?.trim());
    if (!node) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    const tr = range.getBoundingClientRect();
    g.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * pr}px ${cs.fontFamily}`;
    g.fillStyle = cs.color; g.textBaseline = "middle";
    g.fillText(node.nodeValue ?? "", (tr.left - cr.left) * pr, (tr.top - cr.top + tr.height / 2) * pr);
  }

  g.fillStyle = "#ffffff"; g.fillRect(0, H, W, footH);
  g.fillStyle = "#e5e8eb"; g.fillRect(0, H, W, pr);
  g.textBaseline = "middle";
  let y = H + 18 * pr;
  for (const { t, font, color } of rows) {
    g.font = font; g.fillStyle = color;
    g.fillText(t, pad, y);
    y += 20 * pr;
  }
  g.font = legendFont;
  for (const { it, x, row } of keys) {
    const ky = y + row * 20 * pr;
    if (it.vac) drawVacSwatch(g, VAC_LOOK[it.vac], x, ky - 5 * pr, 10 * pr);
    else { g.fillStyle = it.color; roundRect(g, x, ky - 5 * pr, 10 * pr, 10 * pr, 2 * pr); g.fill(); }
    g.fillStyle = "#4e5968"; g.fillText(it.text, x + 15 * pr, ky);
  }
  try { return c.toDataURL("image/png"); } catch { return null; }
}
