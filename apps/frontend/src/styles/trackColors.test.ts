import { beforeAll, describe, expect, it } from "vitest";
import { colors } from "@/design/tokens/colors";
import { VAC_LOOK } from "@/lib/vacancyLook";

// 2026-12-24 색 결정의 가드 — docs/decision-track-vacancy-colors-2026-12-24.md
//   ① 토큰 세 벌(design/tokens/tokens.json · colors.ts · tokens.css)의 값이 같다
//   ② 글자가 얹히는 짝은 WCAG AA 4.5:1 을 넘는다
//   ③ 면 전용 색(연두 · mark · tint)은 글자색으로 쓰지 않는다
type Fs = {
  readFileSync(path: string, encoding: "utf8"): string;
  readdirSync(path: string, options: { recursive: true; encoding: "utf8" }): string[];
};
let json: Record<string, unknown> = {};
let css = "";
let sheets: { name: string; text: string }[] = [];

beforeAll(async () => {
  // 이 앱에는 @types/node 가 없어 동적 import 로 읽는다(BuildingTwinDialog.css.test.ts 와 같은 까닭)
  const fs = (await import("node:" + "fs")) as Fs;
  const { fileURLToPath } = (await import("node:" + "url")) as { fileURLToPath(url: string): string };
  const { dirname, join } = (await import("node:" + "path")) as { dirname(p: string): string; join(...p: string[]): string };
  const src = join(dirname(fileURLToPath(import.meta.url)), "..");
  json = JSON.parse(fs.readFileSync(join(src, "../../../design/tokens/tokens.json"), "utf8")).color;
  css = fs.readFileSync(join(src, "styles/tokens.css"), "utf8");
  sheets = fs.readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".css"))
    .map((name) => ({ name, text: fs.readFileSync(join(src, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "") }));
});

/** `:root` 의 `--이름` 값 — var() 로 이어진 것은 끝까지 따라간다 */
const token = (name: string): string => {
  const value = css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim() ?? "";
  const alias = value.match(/^var\(--([\w-]+)\)$/)?.[1];
  return alias ? token(alias) : value.toUpperCase();
};

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const TRACKS = Object.entries(colors.track);
const STATE_VARS: Record<keyof typeof colors.vacancyState, string> = {
  confirmed: "vacant", probable: "vacant-soft", line: "vacant-line", high: "vacant-high", partial: "vacant-partial",
  occupied: "occupied", occupiedLine: "occupied-line", hold: "hold", noncom: "noncom", noncomLine: "noncom-line",
  unknown: "nodata", unknownLine: "nodata-line",
};

describe("트랙 · 공실 색", () => {
  it("토큰 세 벌의 값이 같다", () => {
    for (const key of ["track", "action", "vacancyState", "vacancy"] as const) expect(json[key], key).toEqual(colors[key]);
    for (const [track, tone] of TRACKS) {
      for (const [step, hex] of Object.entries(tone)) {
        const name = `track-${track}${step === "base" ? "" : `-${step}`}`;
        expect(token(name), name).toBe(hex);
      }
    }
    expect([token("action"), token("action-pressed")]).toEqual([colors.action.base, colors.action.pressed]);
    for (const [key, name] of Object.entries(STATE_VARS)) expect(token(name), name).toBe(colors.vacancyState[key as keyof typeof STATE_VARS]);
    colors.vacancy.forEach((hex, i) => expect(token(`vacancy-${i + 1}`)).toBe(hex));
  });

  it("글자가 얹히는 짝은 AA 4.5:1 을 넘는다", () => {
    const ink = colors.action.base;
    for (const [track, { base, pressed, mark, tint, soft }] of TRACKS) {
      for (const ground of ["#FFFFFF", "#F2F4F6", soft]) expect(contrast(base, ground), `${track} 글자 / ${ground}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#FFFFFF", pressed), `${track} pressed`).toBeGreaterThanOrEqual(4.5);
      for (const ground of [mark, tint]) expect(contrast(ink, ground), `먹색 / ${track} ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const ground of [ink, colors.action.pressed]) expect(contrast("#FFFFFF", ground)).toBeGreaterThanOrEqual(4.5);
    for (const { fill } of Object.values(VAC_LOOK)) expect(contrast(ink, fill), `먹색 / ${fill}`).toBeGreaterThanOrEqual(4.5);
  });

  it("확정과 추정은 색만으로 가르지 않는다 — 추정은 점선이고, 빈 곳만 먹색 윤곽이다", () => {
    expect(VAC_LOOK.confirmed.dashed).toBeUndefined();
    expect([VAC_LOOK.probable.dashed, VAC_LOOK.probable.stripe]).toEqual([true, VAC_LOOK.confirmed.fill]);
    expect(Object.entries(VAC_LOOK).filter(([, look]) => look.line === colors.vacancyState.line).map(([key]) => key))
      .toEqual(["confirmed", "probable", "empty"]);
  });

  it("연두 · mark · tint 는 면에만 쓴다 — 글자색으로 쓰면 흰 바탕에서 읽히지 않는다", () => {
    const asText = /(?<![\w-])color:\s*var\(--(?:vacant(?!-line)|track-\w+-(?:mark|tint)|rail-(?:mark|tint))/;
    expect(sheets.length).toBeGreaterThan(30);
    expect(sheets.filter(({ text }) => asText.test(text)).map(({ name }) => name)).toEqual([]);
  });
});
