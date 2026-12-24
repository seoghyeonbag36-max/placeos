import { beforeAll, describe, expect, it } from "vitest";
import { colors } from "@/design/tokens/colors";
import { VAC_LOOK } from "@/lib/vacancyLook";

// 2026-12-24 색 결정의 가드 — docs/decision-track-vacancy-colors-2026-12-24.md
//   ① 토큰 세 벌(design/tokens/tokens.json · colors.ts · tokens.css)의 값이 같다
//   ② 글자가 얹히는 짝은 WCAG AA 4.5:1 을 넘는다
//   ③ 면 전용 색(연두 · mark · tint)은 글자색으로 쓰지 않는다
//   ④ 색 하나는 말 하나만 한다 — Proposal 과 경고, 추정과 실측이 같은 색으로 보이지 않는다(2026-12-24 다듬기)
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

/** 색상환 위의 각도(HSL) — 색이 얼마나 다른 갈래인지 거칠게 잰다 */
const hue = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  const h = max === r ? (g - b) / (max - min) : max === g ? 2 + (b - r) / (max - min) : 4 + (r - g) / (max - min);
  return (h * 60 + 360) % 360;
};
const hueGap = (a: string, b: string) => { const d = Math.abs(hue(a) - hue(b)); return Math.min(d, 360 - d); };

const TRACKS = Object.entries(colors.track);
const STATE_VARS: Record<keyof typeof colors.vacancyState, string> = {
  confirmed: "vacant", probable: "vacant-soft", probableLine: "vacant-soft-line", line: "vacant-line", high: "vacant-high", partial: "vacant-partial",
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
    for (const [step, hex] of Object.entries(colors.action)) expect(token(step === "base" ? "action" : `action-${step}`), `action-${step}`).toBe(hex);
    for (const [key, name] of Object.entries(STATE_VARS)) expect(token(name), name).toBe(colors.vacancyState[key as keyof typeof STATE_VARS]);
    colors.vacancy.forEach((hex, i) => expect(token(`vacancy-${i + 1}`)).toBe(hex));
  });

  it("글자가 얹히는 짝은 AA 4.5:1 을 넘는다", () => {
    const ink = colors.action.base;
    for (const [track, { base, pressed, mark, tint, soft }] of TRACKS) {
      for (const ground of ["#FFFFFF", "#F2F4F6", soft]) expect(contrast(base, ground), `${track} 글자 / ${ground}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#FFFFFF", pressed), `${track} pressed`).toBeGreaterThanOrEqual(4.5);
      for (const ground of [mark, tint]) expect(contrast(ink, ground), `숲색 / ${track} ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const ground of [ink, colors.action.pressed]) expect(contrast("#FFFFFF", ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ink, colors.action.soft)).toBeGreaterThanOrEqual(4.5);
    for (const { fill } of Object.values(VAC_LOOK)) expect(contrast(ink, fill), `숲색 / ${fill}`).toBeGreaterThanOrEqual(4.5);
  });

  it("작은 보조 글자와 안내 딱지도 AA 4.5:1 을 넘는다", () => {
    const { ui } = colors;
    for (const text of [ui.textSecondary, ui.textSubtle, ui.textTertiary]) {
      for (const ground of ["#FFFFFF", ui.surfaceSunken, ui.surfaceMuted]) expect(contrast(text, ground), `${text} / ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const { soft, ink } of [ui.caution, ui.warn, ui.note, { soft: ui.danger.soft, ink: ui.danger.text }]) {
      expect(contrast(ink, soft), `${ink} / ${soft}`).toBeGreaterThanOrEqual(4.5);
    }
    const theme = sheets.find(({ name }) => name.endsWith("refTheme.css"))!.text;
    const named = (name: string) => theme.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, "i"))![1];
    for (const text of ["muted", "sub", "text-secondary", "text-tertiary", "text-subtle", "grey-600"]) {
      for (const ground of ["surface", "bg", "surface-sunken"]) expect(contrast(named(text), named(ground)), `${text} / ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("Proposal 은 경고 빨강과, 주의색은 Page 노랑과 다른 갈래의 색이다", () => {
    const { danger, caution } = colors.ui;
    for (const warning of [danger.text, danger.ink]) expect(hueGap(colors.track.proposal.base, warning), warning).toBeGreaterThanOrEqual(15);
    expect(hueGap(colors.track.page.base, caution.ink)).toBeGreaterThanOrEqual(15);
  });

  it("추정 딱지는 점선이고 실측 초록 · 주의 · 트랙 색을 빌리지 않는다", () => {
    const all = sheets.map(({ text }) => text).join("\n");
    for (const badge of [".evid-soft", ".mapshell .b-rent-badge", ".fl-badge.is-est", ".dcmp-src.is-est"]) {
      const rule = all.match(new RegExp(`(?:^|\\n)${badge.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
      expect(rule, badge).toMatch(/1px dashed/);
      expect(rule, badge).not.toMatch(/--(?:source|caution|note|warn|track)-/);
    }
  });

  it("확정과 추정은 색만으로 가르지 않는다 — 추정은 점선이고, 확실히 빈 곳만 먹색 윤곽이다", () => {
    expect(VAC_LOOK.confirmed.dashed).toBeUndefined();
    expect([VAC_LOOK.probable.dashed, VAC_LOOK.probable.stripe]).toEqual([true, VAC_LOOK.confirmed.fill]);
    expect(Object.entries(VAC_LOOK).filter(([, look]) => look.line === colors.vacancyState.line).map(([key]) => key))
      .toEqual(["confirmed", "empty"]);
    // 추정 윤곽은 한 단 옅지만 지도에서 점을 알아볼 만큼은 된다(그림 요소 3:1)
    for (const ground of ["#FFFFFF", VAC_LOOK.probable.fill]) expect(contrast(VAC_LOOK.probable.line, ground)).toBeGreaterThanOrEqual(3);
  });

  it("연두 · mark · tint 는 면에만 쓴다 — 글자색으로 쓰면 흰 바탕에서 읽히지 않는다", () => {
    const asText = /(?<![\w-])color:\s*var\(--(?:vacant(?!-line)|track-\w+-(?:mark|tint)|(?:dock|rail)-(?:mark|tint))/;
    expect(sheets.length).toBeGreaterThan(30);
    expect(sheets.filter(({ text }) => asText.test(text)).map(({ name }) => name)).toEqual([]);
  });
});
