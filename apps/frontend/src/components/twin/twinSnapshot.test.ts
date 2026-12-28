/** 「이미지 저장」 — 그림 아래에 근거 · 출처 · 범례가 빠지지 않고 들어가는가. 2D 그림판은 적은 글만 남기는 모의다 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { composeSnapshot } from "./twinSnapshot";

const written: string[] = [];
const pen = () => new Proxy({}, {
  get: (_, k) => (k === "measureText" ? (t: string) => ({ width: t.length * 10 }) : k === "fillText" ? (t: string) => written.push(t) : () => {}),
  set: () => true,
});
const setup = () => {
  written.length = 0;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(pen as never);
  const save = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,x");
  const el = document.createElement("div"), src = document.createElement("canvas"), labels = document.createElement("div");
  Object.defineProperty(el, "clientWidth", { value: 300 });
  src.width = 300; src.height = 200;
  return { el, src, labels, save };
};
afterEach(() => vi.restoreAllMocks());

describe("composeSnapshot", () => {
  it("근거 · 출처와 범례를 그림 아래에 모두 적고, 긴 줄은 잘라내지 않고 나눈다", () => {
    const { el, src, labels, save } = setup();
    const note = "도로와 공원은 OpenStreetMap 기여자 ODbL 길 폭은 추정이고 실측이 아닙니다";
    expect(composeSnapshot(el, src, labels, { footer: ["예시빌딩", note], legend: [{ color: "#fff", text: "공실확정", vac: "confirmed" }, { color: "#ccc", text: "도로" }] })).toContain("data:image/png");
    expect(written[0]).toBe("예시빌딩");
    expect(written.slice(1, -2).join(" ")).toBe(note);
    expect(written.slice(1, -2).length).toBeGreaterThan(1);
    expect(written.slice(-2)).toEqual(["공실확정", "도로"]);
    expect((save.mock.contexts[0] as HTMLCanvasElement).height).toBeGreaterThan(200 + 26 + 60);
  });
  it("그림판을 못 만들면 null — 저장했다고 하지 않는다", () => {
    const { el, src, labels } = setup();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(composeSnapshot(el, src, labels, { footer: [], legend: [] })).toBeNull();
  });
});
