/** 웹과 앱의 갈림 — 웹은 종전 그대로(상대경로 · 계측 있음), 앱은 정식 주소로 부르고 계측을 보내지 않는다. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PLAN = "/api/v1/direct/listings/L1/floor-plan?v=1";
const load = async (mode: string) => {
  vi.stubEnv("MODE", mode);
  vi.resetModules();
  return import("@/lib/api");
};
let calls: ReturnType<typeof vi.fn>;
const urls = () => calls.mock.calls.map((c) => String(c[0]));

beforeEach(() => {
  calls = vi.fn(async () => new Response(JSON.stringify({ status: "ok", version: "1" }), { status: 200 }));
  vi.stubGlobal("fetch", calls);
  URL.createObjectURL = vi.fn(() => "blob:x");
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe("웹 빌드", () => {
  it("상대경로로 부르고 계측을 보낸다", async () => {
    const api = await load("production");
    await api.getHealth();
    await api.fetchMyFloorPlanUrl("tok", PLAN);
    api.sendClientMetric("map_ready", 10);
    api.sendStepCount("sheet-print");
    expect(urls()).toEqual(["/health", PLAN, "/api/v1/metrics/client", "/api/v1/metrics/step"]);
  });
});

describe("앱 빌드", () => {
  it("정식 주소로 부른다", async () => {
    const api = await load("android");
    await api.getHealth();
    await api.getVisits("b1");
    await api.fetchMyFloorPlanUrl("tok", PLAN);
    expect(urls()).toEqual(["https://placeos.co.kr/health", "https://placeos.co.kr/api/v1/visits/b1", `https://placeos.co.kr${PLAN}`]);
  });
  it("KPI 계측을 보내지 않는다", async () => {
    const api = await load("android");
    api.sendClientMetric("map_ready", 10);
    api.sendStepCount("sheet-print");
    expect(calls).not.toHaveBeenCalled();
  });
  it("배치도 주소가 아니면 토큰을 싣지 않는다", async () => {
    const api = await load("android");
    for (const bad of ["https://evil.example/api/v1/direct/listings/L1/floor-plan", "https://placeos.co.kr/api/v1/direct/listings/L1/floor-plan", "/api/v1/auth/me"]) {
      expect(await api.fetchMyFloorPlanUrl("tok", bad)).toBeNull();
    }
    expect(calls).not.toHaveBeenCalled();
  });
});
