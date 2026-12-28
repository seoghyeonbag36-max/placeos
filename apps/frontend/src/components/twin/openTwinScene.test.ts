/** 「3D 트윈으로 보기」의 장면 고르기 — 새 엔진이 안 되면 종전 장면으로 물러난다 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BuildingTwin } from "@/lib/api";
import { sceneFixture } from "@/test/sceneFixture";

const m = vi.hoisted(() => ({ support: vi.fn(), file: vi.fn(), city: vi.fn(), classic: vi.fn() }));
vi.mock("@/lib/sceneSupport", () => ({ sceneSupport: m.support }));
vi.mock("@/lib/sceneGeo", async (load) => ({ ...(await load<typeof import("@/lib/sceneGeo")>()), loadScene: m.file, loadVacant: async () => [] }));
vi.mock("./SceneTwin", () => ({ createSceneTwin: m.city }));
vi.mock("./TwinScene", () => ({ createTwinScene: m.classic }));
import { openTwinScene } from "./openTwinScene";

const twin = (id: string) => ({ id, floors: [], floors_above: 3, floors_below: 0, ring: [], lat: 37.52, lng: 127.02 }) as unknown as BuildingTwin;
const cover = () => [0, 0] as [number, number];
const open = (id: string, signal = new AbortController().signal) =>
  openTwinScene(document.createElement("div"), twin(id), { id: "demo", name: "시험 상권" }, {} as never, { cover, unit: "평" } as never, signal);

beforeEach(() => {
  vi.clearAllMocks();
  m.support.mockReturnValue("full");
  m.file.mockResolvedValue(sceneFixture());
  m.city.mockResolvedValue("새 장면");
  m.classic.mockReturnValue("종전 장면");
});

describe("openTwinScene", () => {
  it("그림 자료에 있는 건물은 무대와 같은 엔진으로 연다", async () => {
    expect(await open("b1")).toBe("새 장면");
    expect(m.city.mock.calls[0][1]).toMatchObject({ building: { k: 0 }, district: { name: "시험 상권" } });
    expect(m.classic).not.toHaveBeenCalled();
  });
  it("자료에 없는 건물 · 자료 받기 실패 · 엔진 실패는 종전 장면으로 — 새 엔진만 아는 설정은 넘기지 않는다", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await open("b9")).toBe("종전 장면");
    m.file.mockRejectedValueOnce(new Error("503"));
    expect(await open("b1")).toBe("종전 장면");
    m.city.mockRejectedValueOnce(new Error("lost"));
    expect(await open("b1")).toBe("종전 장면");
    expect(m.classic.mock.calls.map((c) => c[3])).toEqual([{ unit: "평" }, { unit: "평" }, { unit: "평" }]);
  });
  it("WebGL2 가 없으면 자료도 받지 않는다", async () => {
    m.support.mockReturnValue("none");
    expect(await open("b1")).toBe("종전 장면");
    expect(m.file).not.toHaveBeenCalled();
  });
  it("받는 사이에 창을 닫으면 아무것도 열지 않는다", async () => {
    const stop = new AbortController();
    const got = open("b1", stop.signal);
    stop.abort();
    expect(await got).toBeNull();
    expect(m.city).not.toHaveBeenCalled(); expect(m.classic).not.toHaveBeenCalled();
  });
});
