/**
 * 세로로 늘어선 층 이름표의 자리 — 위에서 내려다보거나 층이 많으면 한 층이 이름표보다 낮게 보인다(2026-12-24).
 *
 * 3D 무대(`scene/labels.ts`)와 「3D 트윈으로 보기」 창(`twin/twinLabels.ts`)이 같이 쓴다. 화면 좌표(px)만 다룬다.
 */
/** `y` 는 그 층의 가운데(px), `rank` 는 고른 층 3 · 빈 층 2 · 나머지 1 */
export interface LabelRow { y: number; rank: number }

/** 위에서 아래로 늘어선 자리를 `gap` 이상 벌린다 — 순서는 그대로, 제자리에서 옮긴 거리는 가장 적게(겹치는 것끼리 묶어 가운데를 맞춘다) */
function spread(ys: readonly number[], gap: number): number[] {
  const runs: { sum: number; n: number }[] = [];
  ys.forEach((y, i) => {
    let run = { sum: y - i * gap, n: 1 };
    for (let up = runs[runs.length - 1]; up && up.sum / up.n > run.sum / run.n; up = runs[runs.length - 1]) {
      run = { sum: up.sum + run.sum, n: up.n + run.n };
      runs.pop();
    }
    runs.push(run);
  });
  return runs.flatMap(({ sum, n }) => Array<number>(n).fill(sum / n)).map((v, i) => v + i * gap);
}

/**
 * 이름표마다 가운데를 둘 높이. 자리가 없으면 null — 적지 않는다.
 * 모두 한 줄(`gap`) 안쪽으로만 옮겨 다 들어가면 다 적는다. 더 옮겨야 하면 어느 층인지 헷갈리므로,
 * 고른 층 · 빈 층을 먼저 벌려 놓고 나머지는 제자리가 비어 있을 때만 적는다.
 */
export function settleRows(rows: readonly LabelRow[], gap: number): (number | null)[] {
  const out: (number | null)[] = rows.map(() => null);
  const place = (ids: readonly number[]): boolean => {
    const down = [...ids].sort((a, b) => rows[a].y - rows[b].y), ys = spread(down.map((i) => rows[i].y), gap);
    if (down.some((id, i) => Math.abs(ys[i] - rows[id].y) > gap)) return false;
    down.forEach((id, i) => { out[id] = ys[i]; });
    return true;
  };
  const order = rows.map((_, i) => i).sort((a, b) => rows[b].rank - rows[a].rank || rows[a].y - rows[b].y);
  if (place(order)) return out;
  const kept: number[] = [];
  for (const id of order) {
    if (rows[id].rank > 1) { if (place([...kept, id])) kept.push(id); }
    else if (out.every((y) => y === null || Math.abs(y - rows[id].y) >= gap)) out[id] = rows[id].y;
  }
  return out;
}
