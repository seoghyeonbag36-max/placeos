/**
 * Proposal 「입점 희망서 작성」이 고른 자리를 읽는 도우미(2026-11-29) — 층 매물 id 와 흐름의 자리 이름에서 건물 · 층을 꺼낸다.
 * 모르면 빈 문자열이다(지어내 채우지 않는다).
 */

/** 층 매물 id(`vfu-{지번}-{층}`)의 층 — 「2」 · 지하(`-B1` · `--1`)면 「지하 1」. 층 매물이 아니거나 모르면 "" */
export function floorFromUnitId(id: string | null | undefined): string {
  const s = id ?? "";
  if (!s.startsWith("vfu-")) return "";
  const m = /-(-|B|b)?(\d{1,3})$/.exec(s);
  if (!m) return "";
  return m[1] ? `지하 ${Number(m[2])}` : String(Number(m[2]));
}

/** 흐름의 자리 이름(「성수빌딩 1층」 · 「○○빌딩 지하 1층」) → 건물 · 층 */
export function splitSpaceLabel(label: string | null | undefined): { building: string; floor: string } {
  const s = (label ?? "").trim();
  const m = /^(.*?)\s*(지하\s*)?(\d{1,3})\s*층$/.exec(s);
  if (!m) return { building: s, floor: "" };
  return { building: m[1].trim(), floor: m[2] ? `지하 ${Number(m[3])}` : String(Number(m[3])) };
}

/** 「2」 · 「지하 1」 → 2 · -1. 모르면 null */
export function floorNumberOf(f: string): number | null {
  const m = /^(지하\s*)?(\d{1,3})$/.exec(f.trim());
  return m ? (m[1] ? -Number(m[2]) : Number(m[2])) : null;
}
