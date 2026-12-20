import { beforeAll, describe, expect, it } from "vitest";

// 참고 시안 UX/UI 는 흐름 · 홈 · 계정에만 걸린다(2026-12-20 사용자 결정).
// 지도 탐색 · 트랙 화면 · 관리자 · 보드가 이 파일의 색을 받으면 PPPP 화면이 시안 색으로 바뀐다 — 그래서 가드를 둔다.
// 이 앱에는 @types/node 가 없어 파일은 동적 import 로 읽는다(components/twin/BuildingTwinDialog.css.test.ts 와 같은 꼴).
let css = "";
let flowApp = "";
let accountDialog = "";
let home = "";
let main = "";

beforeAll(async () => {
  const { readFileSync } = (await import("node:" + "fs")) as { readFileSync(path: string, encoding: "utf8"): string };
  const { fileURLToPath } = (await import("node:" + "url")) as { fileURLToPath(url: string): string };
  const { dirname, join } = (await import("node:" + "path")) as { dirname(p: string): string; join(...p: string[]): string };
  const here = dirname(fileURLToPath(import.meta.url)); // …/src/styles
  const src = (...p: string[]) => join(here, "..", ...p);
  css = readFileSync(join(here, "refTheme.css"), "utf8");
  flowApp = readFileSync(src("flow", "FlowApp.tsx"), "utf8");
  accountDialog = readFileSync(src("components", "AccountDialog.tsx"), "utf8");
  home = readFileSync(src("pages", "Home.tsx"), "utf8");
  main = readFileSync(src("main.tsx"), "utf8");
});

describe("참고 시안 테마 범위", () => {
  it("전역 토큰(:root · html · body)을 덮지 않는다 — 지도 화면은 그대로여야 한다", () => {
    expect(css).not.toMatch(/(^|[\s,}])(:root|html|body)\s*[{,]/m);
  });

  it("테마 클래스는 흐름 · 계정 창 · 홈에만 붙는다", () => {
    expect(flowApp).toContain('className="flow ref-theme"');
    expect(accountDialog).toContain('className="acct-dialog ref-theme"');
    expect(home).toContain('className="acct home ref-theme"');
  });

  it("main.tsx 가 테마 스타일을 실어 준다", () => {
    expect(main).toContain('import "@/styles/refTheme.css";');
  });
});
