/**
 * 자료가 말하지 않는 것을 화면이 말하지 않는다 — 소스의 글자로 지킨다(2026-12-26 · 서비스 비교 보고서 수정 4 · 5).
 *
 * 「직전」 업종은 폐업 기록에만 쓴다. 빈 층 자료의 `was` 는 이름과 달리 나간 세입자가 아니라 그 건물의 대표 업종이다. 그것을 「직전 한식」이라고
 * 적은 화면이 셋 있었고, 다른 화면은 같은 값을 「직전 업종이 아닙니다」라고 설명하고 있었다. 권리금 · 원상회복과 바로 이어지는 말이다.
 *
 * 빈 자리 수에는 「실측」을 붙이지 않는다. 대장과 상가정보를 견준 수이고 현장에서 확인한 빈 층은 0곳이다. 세는 말도 「빈 층」 하나다.
 */
import { beforeAll, expect, it } from "vitest";
import { operatingText } from "@/flow/spaces";
import { floorCounts, vacantText } from "@/lib/vacancyLabels";

type Fs = { readFileSync(path: string, encoding: "utf8"): string; readdirSync(path: string, options: { recursive: true; encoding: "utf8" }): string[] };
/** 인허가 폐업 기록에서 온 값만 쓰는 곳(지번 단위 · 층 불명을 같이 적는다) */
const FROM_CLOSURES = ["components/BuildingViewer.tsx"];
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
let files: { name: string; text: string }[] = [];

beforeAll(async () => {
  // 이 앱에는 @types/node 가 없어 동적 import 로 읽는다(styles/trackColors.test.ts 와 같은 까닭)
  const fs = (await import("node:" + "fs")) as Fs;
  const { fileURLToPath } = (await import("node:" + "url")) as { fileURLToPath(url: string): string };
  const { dirname, join } = (await import("node:" + "path")) as { dirname(p: string): string; join(...p: string[]): string };
  const src = join(dirname(fileURLToPath(import.meta.url)), "..");
  files = fs.readdirSync(src, { recursive: true, encoding: "utf8" }).map((f) => f.replace(/\\/g, "/")).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
    .map((name) => ({ name, text: code(fs.readFileSync(join(src, name), "utf8")) }));
});

it("화면의 「직전 업종」 · 「직전 {값}」은 폐업 기록을 쓰는 곳에만 있다 — 「직전 업종이 아니다」라는 설명은 된다", () => {
  expect(files.length).toBeGreaterThan(150);
  expect(files.filter((f) => /직전\s*(?:[{$]|(?:입점\s*)?업종(?!이 아))/.test(f.text)).map((f) => f.name)).toEqual(FROM_CLOSURES);
});

it("빈 자리 수 옆에 「실측」이 없고, 「빈 호실」 수도 없다 — 옛 내부 보드(#board)만 호실이라고 밝히고 쓴다", () => {
  const users = files.filter((f) => f.name !== "pages/PageDashboard.tsx");
  expect(users.filter((f) => /대장 실측|실측 공실|실측\s*\(추정\)|실측 인벤토리|빈 호실(?! 수가 아)/.test(f.text)).map((f) => f.name)).toEqual([]);
  expect(users.filter((f) => /\.vacant_units\b/.test(f.text)).map((f) => f.name)).toEqual([]);
});

it("빈 층 수는 확정과 추정을 나눠 적고, 없는 쪽은 적지 않는다", () => {
  expect(vacantText({ confirmed: 107, probable: 18 })).toBe("빈 층 125곳(확정 107, 추정 18)");
  expect(vacantText({ confirmed: 1071, probable: 0 })).toBe("빈 층 1,071곳(확정 1,071)");
  expect(vacantText({ confirmed: 0, probable: 0 })).toBe("빈 층 0곳");
  // 층 목록 응답은 거르기 전 전체(counts_all)를 쓴다
  expect(floorCounts({ counts: { confirmed: 1, probable: 0 }, counts_all: { confirmed: 107, probable: 18 } })).toEqual({ confirmed: 107, probable: 18 });
});

it("영업 중인 가게가 자료에 없는 건물에는 「영업 중」이라고 적지 않는다", () => {
  expect(operatingText({ was: "한식", occ_floors: [2], unknown_n: 0 })).toBe("이 건물에서 영업 중: 한식");
  expect(operatingText({ was: "비알코올 ", occ_floors: [], unknown_n: 1 })).toBe("이 건물에서 영업 중: 비알코올");
  expect(operatingText({ was: "", occ_floors: [1], unknown_n: 0 })).toBe("이 건물에서 영업 중: 업종 미상");
  expect(operatingText({ was: "한식", occ_floors: [], unknown_n: 0 })).toBe("이 건물에 영업 중인 가게 기록 없음");
});
