/**
 * ⛔ PPPP 화면 보존 규칙 — 짝 가드: Plan 을 **켠** 상태(2026-12-01)
 *
 * 2026-12-01 사용자 지시 「SpaceOS plan 파트 데이터는 없애지말고 화면에만 안보이게 설정」으로 Plan(키 posting · PostingConsole)은
 * lib/screenFlags.PLAN_ON_SCREEN 한 값으로 화면에서만 숨겼다. 이 파일은 그 값을 켜면(여기서는 @/test/planOnScreen 으로 바꿔 넣는다)
 *   ① 레일이 Platform · Page · Proposal · Plan 넷으로 돌아오고 Plan 버튼이 **자기 구현 모듈**을 그리며
 *   ② 랜딩 질문이 넷, 상권 소개 하단 주 버튼이 「네 단계」, 건물주 탭이 Page · Proposal · Plan 셋으로 돌아오고
 *   ③ 실제 PostingConsole 모듈이 지워지지 않고 남아 있음을 잠근다(「데이터는 없애지 말고」).
 * 숨긴 기본 상태는 src/ppppScreens.test.tsx 가 잠근다. 두 파일 다 지우거나 · 건너뛰거나 · 기대값을 맞춰 바꾸는 것은 규칙 위반이다
 * → 루트 CLAUDE.md 「PPPP 화면 보존 규칙」 · docs/decision-plan-hidden-2026-12-01.md
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "@/App";
import Landing from "@/pages/Landing";
import { OwnerTabs } from "@/flow/screens/OwnerTabs";
import { clearFlow, FLOW_KEY } from "@/flow/state";
import { clearToken } from "@/lib/session";
import { installNaverStub, removeNaverStub } from "@/test/naverStub";
import { installFetchStub, type FetchStub } from "@/test/fetchStub";
import { district } from "@/test/fixtures";

vi.mock("@/lib/naverMap", () => ({ loadNaverMaps: () => Promise.resolve(), describeNaverMapError: String }));
vi.mock("@/lib/screenFlags", async () => (await import("@/test/planOnScreen")).planOnScreen);

/* 네 구현 모듈의 표식 — ppppScreens.test.tsx 와 같다(배선을 본다) */
vi.mock("@/pages/PlatformConsole", async () => {
  const { createElement } = await import("react");
  return { default: ({ districtId }: { districtId?: string }) => createElement("div", { "data-pppp-impl": "platform", "data-district": districtId }) };
});
vi.mock("@/pages/MapShell", async () => {
  const { createElement } = await import("react");
  return { default: ({ workspace }: { workspace: { districtId: string } }) => createElement("div", { "data-pppp-impl": "page", "data-district": workspace.districtId }) };
});
vi.mock("@/pages/ProposalConsole", async () => {
  const { createElement } = await import("react");
  return { default: ({ districtId }: { districtId?: string }) => createElement("div", { "data-pppp-impl": "proposal", "data-district": districtId }) };
});
vi.mock("@/pages/PostingConsole", async () => {
  const { createElement } = await import("react");
  return { default: ({ districtId }: { districtId?: string }) => createElement("div", { "data-pppp-impl": "posting", "data-district": districtId }) };
});

const ALL_TRACKS = [["platform", "Platform"], ["page", "Page"], ["proposal", "Proposal"], ["posting", "Plan"]];
const LOAD = { timeout: 10000 };
const INDUSTRIES = [{ key: "cafe", label: "카페·디저트", input: "카페", model_label: "카페", fit_unavailable_reason: null }];

function stub(): FetchStub {
  return installFetchStub([
    { match: /\/ai\/industries$/, body: { industries: INDUSTRIES } },
    { match: /\/commercial-districts$/, body: [district("seongsu", { name: "성수동 카페거리", gu: "성동구" }), district("garosugil", { name: "가로수길" })] },
    { match: /\/auth\/providers$/, body: { google_client_id: null, naver_enabled: false, kakao_enabled: false } },
  ]);
}
const open = (hash: string) => window.history.replaceState(null, "", `/${hash}`);

async function railTracks(): Promise<string[][]> {
  const rail = await screen.findByRole("navigation", { name: "주요 화면" }, LOAD);
  await waitFor(() => expect(rail.querySelectorAll("button[data-track]").length).toBeGreaterThan(0), LOAD);
  return Array.from(rail.querySelectorAll("button[data-track]")).map((b) => [b.getAttribute("data-track") ?? "", b.textContent ?? ""]);
}
const impl = (track: string) => waitFor(() => {
  const el = document.querySelector<HTMLElement>(`[data-pppp-impl="${track}"]`);
  if (!el) throw new Error(`${track} 구현 모듈이 화면에 없다`);
  return el;
}, LOAD);

beforeEach(() => { installNaverStub(); clearToken(); clearFlow(); });
afterEach(() => { cleanup(); removeNaverStub(); clearToken(); clearFlow(); window.history.replaceState(null, "", "/"); });

describe("PPPP 짝 가드 — Plan 을 켜면(lib/screenFlags) 넷이 그대로 돌아온다(2026-12-01)", { timeout: 60000 }, () => {
  it("레일이 Platform · Page · Proposal · Plan 넷이고, Plan 버튼은 자기 구현 모듈(PostingConsole)을 그린다", async () => {
    stub();
    open("#/explore");
    render(<App />);
    expect(await railTracks()).toEqual(ALL_TRACKS);
    await impl("platform");
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    await impl("posting");
    expect(screen.getByRole("button", { name: "Plan" }).getAttribute("aria-current")).toBe("page");
  });

  it("옛 주소 track=posting 은 계산 화면을 연다", async () => {
    stub();
    open("#/explore?track=posting&district=garosugil");
    render(<App />);
    expect((await impl("posting")).getAttribute("data-district")).toBe("garosugil");
  });

  it("랜딩 질문이 넷 · 건물주 탭이 셋이고, 상권 소개 하단 주 버튼은 「네 단계」다", async () => {
    const view = render(<Landing />);
    const steps = within(document.getElementById("how")!).getAllByRole("listitem");
    expect(steps.map((li) => li.getAttribute("data-track"))).toEqual(ALL_TRACKS.map(([track]) => track));
    view.unmount();
    const tabs = render(<>{OwnerTabs({ current: "page" })}</>);
    expect([...screen.getByRole("navigation", { name: "건물주 화면" }).querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Page", "Proposal", "Plan"]);
    tabs.unmount();
    stub();
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "seongsu" }));
    open("#/district/garosugil");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "이 상권 네 단계로 따져 보기" }, LOAD));
    expect(window.location.hash).toBe("#/explore?track=platform&district=garosugil");
  });

  it("실제 계산 화면 모듈(pages/PostingConsole)은 지우지 않았다 — 화면에서만 숨겼다", async () => {
    const real = await vi.importActual<typeof import("@/pages/PostingConsole")>("@/pages/PostingConsole");
    expect(typeof real.default).toBe("function");
  });
});
