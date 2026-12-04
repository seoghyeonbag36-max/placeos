import { beforeAll, describe, expect, it } from "vitest";

// 대화상자 CSS 를 글자로 읽어 규칙 순서를 본다(브라우저 없이 · jsdom 은 미디어 쿼리를 계산하지 않는다).
// vitest 는 .css 를 `?raw` 로 불러도 빈 글자로 바꾸므로 파일을 직접 읽는다 — 이 앱에는 @types/node 가 없어 동적 import 로.
let css = "";
beforeAll(async () => {
  const { readFileSync } = (await import("node:" + "fs")) as { readFileSync(path: string, encoding: "utf8"): string };
  const { fileURLToPath } = (await import("node:" + "url")) as { fileURLToPath(url: string): string };
  const { dirname, join } = (await import("node:" + "path")) as { dirname(p: string): string; join(...p: string[]): string };
  // `new URL("./x.css", import.meta.url)` 꼴은 Vite 가 자산 주소(http)로 바꾼다 — 이 파일 경로에서 폴더를 구해 붙인다
  css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "BuildingTwinDialog.css"), "utf8");
});

interface CssRule { sel: string[]; props: string[]; start: number; end: number; media?: string }

/** 주석을 지운 CSS 를 규칙(선택자 · 속성 이름 · 위치)으로 나눈다 — @media 안은 한 겹, 다른 @규칙은 건너뛴다 */
function cssRules(src: string): CssRule[] {
  const s = src.replace(/\/\*[\s\S]*?\*\//g, (m) => " ".repeat(m.length));
  const out: CssRule[] = [];
  const walk = (from: number, to: number, media?: string) => {
    let j = from;
    while (j < to) {
      const open = s.indexOf("{", j);
      if (open < 0 || open >= to) return;
      let depth = 1;
      let k = open + 1;
      for (; k < to && depth; k++) depth += s[k] === "{" ? 1 : s[k] === "}" ? -1 : 0;
      const head = s.slice(j, open).trim();
      if (head.startsWith("@media")) walk(open + 1, k - 1, head);
      else if (!head.startsWith("@")) {
        out.push({
          sel: head.split(",").map((x) => x.trim().replace(/\s+/g, " ")),
          props: s.slice(open + 1, k - 1).split(";").map((d) => d.split(":")[0].trim()).filter(Boolean),
          start: j, end: k, media,
        });
      }
      j = k;
    }
  };
  walk(0, s.length);
  return out;
}

describe("BuildingTwinDialog.css — 미디어 쿼리 순서", () => {
  it("규칙을 읽는다 — 휴대폰(≤760px) 블록이 있고 그 안에 확대 · 축소 단추 숨김이 있다", () => {
    expect(css.length).toBeGreaterThan(1000);
    const mobile = cssRules(css).filter((r) => r.media?.includes("max-width: 760px"));
    expect(mobile.length).toBeGreaterThan(10);
    expect(mobile.some((r) => r.sel.includes(".twin3d-zoom") && r.props.includes("display"))).toBe(true);
  });

  // 2026-12-04 운영 확인: 휴대폰 블록이 파일 가운데 있어, 뒤에 온 같은 선택자 일반 규칙
  // (.twin3d-zoom 의 display:flex · .twin3d-area 의 위치 · 여백)이 휴대폰 선언을 덮었다 — 휴대폰에 확대 단추가 그대로 보였다.
  it("미디어 쿼리 안 선언을 뒤쪽의 같은 선택자 일반 규칙이 다시 덮지 않는다", () => {
    const all = cssRules(css);
    const clobbered: string[] = [];
    for (const m of all.filter((r) => r.media)) {
      for (const b of all) {
        if (b.media || b.start < m.end) continue;
        for (const sel of m.sel) {
          if (!b.sel.includes(sel)) continue;
          for (const p of m.props) if (b.props.includes(p)) clobbered.push(`${m.media} ${sel} { ${p} }`);
        }
      }
    }
    expect(clobbered).toEqual([]);
  });
});
