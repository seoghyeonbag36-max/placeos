/**
 * Plan 화면 숨김(2026-12-01 사용자 지시 「SpaceOS plan 파트 데이터는 없애지말고 화면에만 안보이게 설정」) — 실제 App · 흐름에서 본다.
 * 설정은 lib/screenFlags.PLAN_ON_SCREEN 하나다. 숨긴 동안:
 *   - 레일 · 단계 머리에 Plan 이 없다(「2 / 3 · PAGE」 · 「세 단계 진행 순서」)
 *   - Platform 에 「이 업종으로 입점 계산」(onTryIndustry), Proposal 끝에 「계약을 맺었다면 · Plan 으로」(onOpenPlan)를 넘기지 않는다
 *   - 옛 주소 track=posting 은 Page 에서 그 건물을 연다 — 계산 화면을 열지 않는다
 *   - 건물주 Plan 주소(#/owner/plans)는 건물주 첫 탭(#/owner)으로, 한 건(#/owner/plan/<대화 id>)은 문의함의 그 대화(#/inquiry/<id>)로 바뀐다
 *     (2026-12-11 사용자 지시 「건물주가 받은 plan 문서는 문서함(문의함)에만 보이게」)
 * 계산 화면의 코드는 남아 있다 — 켠 상태는 App.test.tsx · ppppScreens.planOn.test.tsx 가 본다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WorkspaceApp } from "@/App";
import FlowApp from "@/flow/FlowApp";
import { PLAN_ON_SCREEN } from "@/lib/screenFlags";
import { saveToken, clearToken } from "@/lib/session";
import { installNaverStub, removeNaverStub } from "@/test/naverStub";
import { installFetchStub } from "@/test/fetchStub";
import { buildings, district, postings, rentHeatmap } from "@/test/fixtures";

vi.mock("@/lib/naverMap", () => ({ loadNaverMaps: () => Promise.resolve(), describeNaverMapError: String }));

/* Platform · Proposal 은 받은 props 만 기록한다(배선을 본다). Page(MapShell)는 실제 화면이다 */
const seen: { platform?: Record<string, unknown>; proposal?: Record<string, unknown> } = {};
vi.mock("@/pages/PlatformConsole", async () => {
  const { createElement } = await import("react");
  return { default: (props: Record<string, unknown>) => { seen.platform = props; return createElement("div", { "data-impl": "platform" }); } };
});
vi.mock("@/pages/ProposalConsole", async () => {
  const { createElement } = await import("react");
  return { default: (props: Record<string, unknown>) => { seen.proposal = props; return createElement("div", { "data-impl": "proposal" }); } };
});
vi.mock("@/pages/PostingConsole", async () => {
  const { createElement } = await import("react");
  return { default: () => createElement("div", { "data-impl": "posting" }) };
});

const App = () => <WorkspaceApp token="jwt.test.token" initialBusiness={{ status: "browsing" }} />;
const LOAD = { timeout: 20000 };

function mount() {
  const api = installFetchStub([
    { match: /commercial-districts$/, body: [district("garosugil", { name: "가로수길" })] },
    { match: /heatmap\/buildings\?/, body: buildings([{ id: "g1", name: "검토 건물", status: "empty" }]) },
    { match: /heatmap\/rent\?/, body: rentHeatmap("garosugil") },
    { match: /garosugil\/postings$/, body: postings("garosugil", 2) },
  ]);
  render(<App />);
  return api;
}
const rail = () => [...screen.getByRole("navigation", { name: "주요 화면" }).querySelectorAll("button[data-track]")].map((b) => b.getAttribute("data-track"));

beforeEach(() => { installNaverStub(); saveToken("jwt.test.token"); seen.platform = undefined; seen.proposal = undefined; });
afterEach(() => { cleanup(); removeNaverStub(); clearToken(); window.history.replaceState(null, "", "/"); });

describe("Plan 화면 숨김(2026-12-01) — 기본 설정", { timeout: 60000 }, () => {
  it("설정의 기본값은 숨김이다(PLAN_ON_SCREEN = false) — 다시 켜려면 lib/screenFlags 한 줄", () => {
    expect(PLAN_ON_SCREEN).toBe(false);
  });

  it("레일은 Platform · Page · Proposal 이고, Page 단계 머리는 「2 / 3」 · 세 단계다", async () => {
    mount();
    await waitFor(() => expect(rail()).toEqual(["platform", "page", "proposal"]), LOAD);
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    await waitFor(() => expect(document.querySelector(".explore-step-count")?.textContent).toBe("2 / 3 · PAGE"), LOAD);
    expect(screen.getByRole("list", { name: "세 단계 진행 순서" })).toBeTruthy();
  });

  it("Platform 에 「이 업종으로 입점 계산」, Proposal 끝에 「계약을 맺었다면 · Plan 으로」를 넘기지 않는다", async () => {
    mount();
    await waitFor(() => expect(seen.platform).toBeDefined(), LOAD);
    expect(seen.platform!.onTryIndustry).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Proposal" }));
    await waitFor(() => expect(seen.proposal).toBeDefined(), LOAD);
    expect(seen.proposal!.onOpenPlan).toBeUndefined();
  });

  it("옛 주소 track=posting 은 Page 에서 그 건물을 연다 — 계산 화면을 열지 않는다", async () => {
    window.history.replaceState(null, "", "/#/explore?track=posting&district=garosugil&building=g1");
    const api = mount();
    await waitFor(() => expect(document.querySelector(".b-detail .b-name")?.textContent).toBe("검토 건물"), LOAD);
    expect(screen.getByRole("button", { name: "Page" }).getAttribute("aria-current")).toBe("page");
    expect(document.querySelector('[data-impl="posting"]')).toBeNull();
    expect(api.count(/simulate-revenue$/)).toBe(0);
  });

  it("건물주 Plan 주소(#/owner/plans)는 건물주 첫 탭(#/owner)으로 바뀐다", async () => {
    installFetchStub([]);
    window.history.replaceState(null, "", "/#/owner/plans");
    render(<FlowApp token={null} />);
    await waitFor(() => expect(window.location.hash).toBe("#/owner"), LOAD);
    expect(screen.queryByText(/계약한 자리의 Plan/)).toBeNull();
  });

  it("건물주 Plan 한 건 주소(#/owner/plan/<id>)는 문의함의 그 대화(#/inquiry/<id>)로 바뀐다 — 받은 Plan 은 문의함에서만 읽는다(2026-12-11)", async () => {
    installFetchStub([]);
    window.history.replaceState(null, "", "/#/owner/plan/I1");
    render(<FlowApp token={null} />);
    await waitFor(() => expect(window.location.hash).toBe("#/inquiry/I1"), LOAD);
    expect(screen.queryByText(/계약한 자리의 Plan/)).toBeNull();
  });
});
