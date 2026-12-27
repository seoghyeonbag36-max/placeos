/**
 * 지도 탐색 깊은 링크(2026-10-24) — 홈의 「지도에서 내 자리 보기」·지도 미리보기가 트랙·상권·건물을 쿼리로 싣는다.
 *
 * 이 파일은 PPPP 화면 보존 가드(ppppScreens.test.tsx)가 아니다 — 가드는 그대로 두고, 새 진입로가 **같은 세 화면**으로
 * 가는지만 본다. 세 구현 모듈은 가드와 같은 방식(data-pppp-impl 표식)으로 대신 그린다. 보려는 것은 배선이다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "@/App";
import FlowApp from "@/flow/FlowApp";
import { clearFlow, FLOW_KEY } from "@/flow/state";
import { explorePath, isExploreHash, parseExplore } from "@/flow/route";
import type { AnswerOrder } from "@/flow/useAnswerOrder";
import { clearToken } from "@/lib/session";
import { installNaverStub, removeNaverStub } from "@/test/naverStub";
import { installFetchStub } from "@/test/fetchStub";
import { district } from "@/test/fixtures";

vi.mock("@/lib/naverMap", () => ({ loadNaverMaps: () => Promise.resolve(), describeNaverMapError: String }));
// 2026-12-01 — Plan 은 화면에서만 숨겼다(lib/screenFlags). 이 파일은 숨긴 계산 화면 · 인계의 코드를 계속 검증하므로 설정을 켠 채 돈다.
//   기본(숨김) 화면은 src/ppppScreens.test.tsx · src/planHidden.test.tsx 가 본다.
vi.mock("@/lib/screenFlags", async () => (await import("@/test/planOnScreen")).planOnScreen);
vi.mock("@/pages/PlatformConsole", async () => {
  const { createElement } = await import("react");
  return { default: ({ districtId, answers }: { districtId?: string; answers?: AnswerOrder | null }) => createElement("div", { "data-pppp-impl": "platform", "data-district": districtId,
    "data-order": answers && (answers.match ? `${answers.same ? "" : "바뀜 "}${answers.match.districts.map((d) => d.id).join(",")}` : String(answers.match)) }) };
});
vi.mock("@/pages/MapShell", async () => {
  const { createElement } = await import("react");
  type Workspace = { districtId: string; selectedId: string | null };
  return { default: ({ workspace, floorPick, onWorkspaceChange, onReview }: { workspace: Workspace; floorPick?: { buildingId: string; lv: number } | null;
    onWorkspaceChange: (update: (w: Workspace) => Workspace) => void; onReview: (at: { districtId: string; buildingId: string; buildingName: string }) => void }) =>
    createElement("div", { "data-pppp-impl": "page", "data-district": workspace.districtId, "data-selected": workspace.selectedId ?? "",
      "data-floor": floorPick && floorPick.buildingId === workspace.selectedId ? floorPick.lv : "" },
    createElement("button", { onClick: () => onWorkspaceChange((w) => ({ ...w, selectedId: "B2" })) }, "B2 고르기"),
    createElement("button", { onClick: () => onReview({ districtId: workspace.districtId, buildingId: workspace.selectedId!, buildingName: "고른 건물" }) }, "희망서 쓰기")) };
});
vi.mock("@/pages/PostingConsole", async () => {
  const { createElement } = await import("react");
  return { default: ({ districtId, selection }: { districtId?: string; selection?: { buildingId: string; buildingName: string } }) =>
    createElement("div", { "data-pppp-impl": "posting", "data-district": districtId, "data-building": selection?.buildingId ?? "",
      "data-building-name": selection?.buildingName ?? "" }) };
});

const LOAD = { timeout: 10000 };
const open = (hash: string) => window.history.replaceState(null, "", `/${hash}`);
const impl = (track: string) => waitFor(() => {
  const el = document.querySelector<HTMLElement>(`[data-pppp-impl="${track}"]`);
  if (!el) throw new Error(`${track} 구현 모듈이 화면에 없다`);
  return el;
}, LOAD);

function stub() {
  return installFetchStub([
    { match: /\/ai\/industries$/, body: { industries: [{ key: "cafe", label: "카페·디저트", input: "카페", model_label: "카페", fit_unavailable_reason: null }] } },
    { match: /\/commercial-districts$/, body: [district("seongsu", { name: "성수동 카페거리", gu: "성동구" }), district("garosugil", { name: "가로수길" })] },
    { match: /\/auth\/providers$/, body: { google_client_id: null, naver_enabled: false, kakao_enabled: false } },
  ]);
}

beforeEach(() => {
  installNaverStub();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  clearToken();
  clearFlow();
});
afterEach(() => {
  cleanup();
  removeNaverStub();
  clearToken();
  clearFlow();
  window.history.replaceState(null, "", "/");
});

describe("지도 탐색 주소 — explorePath · parseExplore", () => {
  it("대상이 없으면 #/explore 그대로이고, 트랙·상권·건물을 실으면 되읽힌다", () => {
    expect(explorePath()).toBe("/explore");
    const path = explorePath({ track: "page", district: "seongsu", building: "B 1" });
    expect(parseExplore(`#${path}`)).toEqual({ track: "page", district: "seongsu", building: "B 1" });
    expect(parseExplore("#/explore")).toEqual({ track: null, district: null, building: null });
    expect(parseExplore("#/explore/")).toEqual({ track: null, district: null, building: null });
  });

  it("지도 탐색이 아닌 해시는 null — 모르는 트랙 이름은 버린다", () => {
    for (const h of ["", "#", "#/home", "#/explorer", "#/district/seongsu", "#login", "#/spaces?track=page"]) {
      expect(isExploreHash(h), h).toBe(false);
    }
    expect(parseExplore("#/explore?track=admin")?.track).toBeNull();
  });
});

describe("깊은 링크로 연 지도 탐색 — PPPP 화면(2026-11-29 넷) 그대로, 첫 화면과 선택만 다르다", { timeout: 60000 }, () => {
  it("Page 트랙 · 상권 · 건물로 연다 — 레일은 Page 가 현재이고 그 건물이 골라져 있다", async () => {
    stub();
    open("#/explore?track=page&district=seongsu&building=B1");
    render(<App />);
    const page = await impl("page");
    expect(page.getAttribute("data-district")).toBe("seongsu");
    expect(page.getAttribute("data-selected")).toBe("B1");
    expect(screen.getByRole("button", { name: "Page" }).getAttribute("aria-current")).toBe("page");
    // 레일 넷은 그대로다
    const rail = screen.getByRole("navigation", { name: "주요 화면" });
    expect(Array.from(rail.querySelectorAll("button[data-track]")).map((b) => b.textContent)).toEqual(["Platform", "Page", "Proposal", "Plan"]);
  });

  it("상권을 싣지 않으면 흐름의 상권으로 · 트랙을 싣지 않거나 모르는 트랙이면 첫 화면 규칙(Platform)대로", async () => {
    stub();
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "seongsu" }));
    open("#/explore?track=program&building=B1");
    render(<App />);
    expect((await impl("platform")).getAttribute("data-district")).toBe("seongsu");
  });

  it("Posting 트랙에 건물을 실으면 그 건물의 입점 계산으로 연다 — 이름은 흐름이 적어 둔 건물 이름", async () => {
    stub();
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "seongsu",
      spaceId: "vfu-B1-1", spaceLabel: "B1 건물 1층", spaceAt: { buildingId: "B1", name: "B1 건물", lat: 37.52, lng: 127.02 } }));
    open("#/explore?track=posting&district=seongsu&building=B1");
    render(<App />);
    const posting = await impl("posting");
    expect(posting.getAttribute("data-building")).toBe("B1");
    expect(posting.getAttribute("data-building-name")).toBe("B1 건물");
  });

  it("흐름에서 고른 자리의 건물로 열면 Page 에 그 층도 골라져 있다 — 희망서에 적히는 층과 같다. 다른 건물이면 층은 모른다(2026-12-27)", async () => {
    stub();
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "seongsu",
      spaceId: "vfu-B1-3", spaceLabel: "B1 건물 3층", spaceAt: { buildingId: "B1", name: "B1 건물", lat: 37.52, lng: 127.02 } }));
    for (const [building, floor] of [["B1", "3"], ["B9", ""]]) {
      open(`#/explore?track=page&district=seongsu&building=${building}`);
      render(<App />);
      const page = await impl("page");
      expect([page.getAttribute("data-selected"), page.getAttribute("data-floor")]).toEqual([building, floor]);
      cleanup();
    }
  });

  it("희망서를 연 뒤 Page 에서 다른 건물을 고르고 탭으로 돌아오면 주소도 그 건물이다 — 앞 건물이 남으면 새로고침 · 뒤로가기가 앞 건물의 희망서를 연다(2026-12-27)", async () => {
    stub();
    open("#/explore?track=page&district=seongsu&building=B1");
    render(<App />);
    await impl("page");
    fireEvent.click(screen.getByRole("button", { name: "희망서 쓰기" }));
    expect(window.location.hash).toBe("#/explore?track=proposal&district=seongsu&building=B1");
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    await impl("page");
    fireEvent.click(screen.getByRole("button", { name: "B2 고르기" }));
    fireEvent.click(screen.getByRole("button", { name: "Proposal" }));
    expect(window.location.hash).toBe("#/explore?track=proposal&district=seongsu&building=B2");
  });

  it("흐름 앱은 쿼리가 붙은 #/explore 도 홈으로 되감지 않는다(10-21 되감기와 같은 자리)", async () => {
    stub();
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "seongsu" }));
    open("#/home");
    render(<FlowApp token={null} />);
    await screen.findAllByRole("link", { name: "지도" }, LOAD);
    act(() => {
      window.history.pushState(null, "", "/#/explore?track=page&district=seongsu&building=B1");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(window.location.hash).toBe("#/explore?track=page&district=seongsu&building=B1");
  });
});

describe("맞춤 상권에서 고른 후보(2026-12-22) — 세 화면을 바꾸지 않고 상권만 오간다", { timeout: 60000 }, () => {
  const PICKS = [{ id: "seongsu", name: "성수동 카페거리" }, { id: "garosugil", name: "가로수길" }];
  const save = (picks: typeof PICKS) => window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "seongsu", target: { picks } }));
  const bar = () => screen.getByRole("group", { name: "고른 상권" });
  const current = () => within(bar()).getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
  const proposalOf = (id: string) => waitFor(() => expect(document.querySelector(".proposal-console")?.getAttribute("data-district")).toBe(id), LOAD);

  it("Platform 에서 다른 후보를 누르면 그 자리에서 상권만 바뀌고, Page 로 넘어가도 그 상권이다", async () => {
    stub();
    save(PICKS);
    open("#/explore?track=platform&district=seongsu");
    render(<App />);
    await impl("platform");
    expect(current()).toEqual(["성수동 카페거리"]);
    fireEvent.click(within(bar()).getByRole("button", { name: "가로수길" }));
    await waitFor(() => expect(document.querySelector('[data-pppp-impl="platform"]')!.getAttribute("data-district")).toBe("garosugil"));
    expect(current()).toEqual(["가로수길"]);
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    expect((await impl("page")).getAttribute("data-district")).toBe("garosugil");
    fireEvent.click(within(bar()).getByRole("button", { name: "성수동 카페거리" }));
    await waitFor(() => expect(document.querySelector('[data-pppp-impl="page"]')!.getAttribute("data-district")).toBe("seongsu"));
  });

  it("상권을 바꾸면 오른쪽 칸이 새로 그려져도 초점은 누른 상권 단추에 남고, Platform 은 보던 단계 그대로다", async () => {
    stub();
    save(PICKS);
    open("#/explore?track=platform&district=seongsu&step=3");
    render(<App />);
    await impl("platform");
    const press = (name: string) => { const b = within(bar()).getByRole("button", { name }); b.focus(); fireEvent.click(b); };
    press("가로수길");
    await waitFor(() => expect(current()).toEqual(["가로수길"]));
    expect(document.activeElement?.textContent).toBe("가로수길");
    expect(window.location.hash).toBe("#/explore?track=platform&district=garosugil&step=3");   // 같은 질문을 상권마다 견준다
    // 허브 탭 「지도」는 트랙 없이 연다 — 그 주소에서도 보던 단계다
    open("#/explore?step=2");
    press("성수동 카페거리");
    await waitFor(() => expect(current()).toEqual(["성수동 카페거리"]));
    expect(window.location.hash).toBe("#/explore?district=seongsu&step=2");
    // Page 의 단계는 고른 건물에 대한 것이라 처음으로 간다
    open("#/explore?track=page&district=garosugil&building=B1&step=4");
    act(() => { window.dispatchEvent(new HashChangeEvent("hashchange")); });
    await impl("page");
    press("성수동 카페거리");
    await waitFor(() => expect(current()).toEqual(["성수동 카페거리"]));
    expect(document.activeElement?.textContent).toBe("성수동 카페거리");
    expect(window.location.hash).toBe("#/explore?track=page&district=seongsu");
  });

  it("Proposal 은 자리 하나에 대한 문서라, 다른 후보를 누르면 그 상권의 빈 자리(Page)부터 연다", async () => {
    stub();
    save(PICKS);
    open("#/explore?track=proposal&district=seongsu&building=B1");
    render(<App />);
    await proposalOf("seongsu");
    expect(within(bar()).getByText("다른 상권을 누르면 그 상권의 빈 자리(Page)부터 열려요. 여기 적은 내용은 남지 않아요.")).toBeTruthy();
    const press = (b: HTMLElement) => { b.focus(); fireEvent.click(b); };
    press(within(bar()).getByRole("button", { name: "가로수길" }));
    const page = await impl("page");
    expect(page.getAttribute("data-district")).toBe("garosugil");
    expect(page.getAttribute("data-selected")).toBe("");        // 앞 상권에서 고른 건물을 끌고 가지 않는다
    expect(document.activeElement?.textContent).toBe("가로수길");   // 화면이 바뀌어도 초점은 누른 상권 단추다
    // 레일로 다시 연 Proposal 의 주소도 새 상권이다 — 앞 상권 · 건물이 남으면 새로고침 · 뒤로가기에서 앞 상권으로 돌아간다
    press(screen.getByRole("button", { name: "Proposal" }));
    await proposalOf("garosugil");
    expect(window.location.hash).toBe("#/explore?track=proposal&district=garosugil");
    // 레일로 오갈 때는 레일에 남는다 — 상권 단추가 초점을 뺏지 않는다
    press(screen.getByRole("button", { name: "Page" }));
    await impl("page");
    expect(document.activeElement?.textContent).toContain("Page");
    act(() => { window.history.back(); });
    await proposalOf("garosugil");
    // 거기서 뒤로 두 번이면 떠나온 희망서다 — 그 상권 · 그 건물 그대로
    act(() => { window.history.back(); });
    await waitFor(() => expect(window.location.hash).toBe("#/explore?track=page&district=garosugil"));
    act(() => { window.history.back(); });
    await proposalOf("seongsu");
    expect(window.location.hash).toBe("#/explore?track=proposal&district=seongsu&building=B1");
  });

  it("후보가 한 곳이거나 없으면, 또 후보가 아닌 상권으로 열었으면(「다른 상권 직접 고르기」) 줄을 그리지 않는다", async () => {
    stub();
    for (const [picks, district] of [[[], "seongsu"], [PICKS.slice(0, 1), "seongsu"], [PICKS, "yeonnam"]] as const) {
      save([...picks]);
      open(`#/explore?track=platform&district=${district}`);
      const { unmount } = render(<App />);
      await impl("platform");
      expect(screen.queryByRole("group", { name: "고른 상권" })).toBeNull();
      unmount();
    }
  });

  it("서울에서 고른 후보는 고양·파주 전용 지도에 나오지 않는다 — 누를 상권이 그 지도에 없다", async () => {
    stub();
    save(PICKS);
    vi.resetModules();                    // 범위는 모듈이 불릴 때 주소로 정해진다(lib/siteScope)
    window.history.replaceState(null, "", "/?region=goyang-paju#/explore?track=platform&district=seongsu");
    try {
      const Scoped = (await import("@/App")).default;
      render(<Scoped />);
      await impl("platform");
      expect(screen.queryByRole("group", { name: "고른 상권" })).toBeNull();
    } finally { window.sessionStorage.clear(); vi.resetModules(); }
  });

  it("답의 순서는 한 번만 받아 상권을 오가도 그대로 쓴다. 업종을 바꾸면 앞 업종의 파는 것을 빼고 다시 견준다(수정 6)", async () => {
    const api = installFetchStub([
      { match: /\/ai\/industries$/, body: { industries: [
        { key: "cafe", label: "카페·디저트", input: "카페", model_label: "카페", fit_unavailable_reason: null },
        { key: "bar", label: "술집", input: "주점", model_label: null, fit_unavailable_reason: "추천 모델이 다루지 않는 업종" }] } },
      { match: /\/commercial-districts$/, body: [district("seongsu", { name: "성수동 카페거리", gu: "성동구" }), district("garosugil", { name: "가로수길" })] },
      { match: /\/founder\/district-match$/, body: { districts: [{ id: "garosugil" }, { id: "seongsu" }] } },
      { match: /\/auth\/providers$/, body: { google_client_id: null, naver_enabled: false, kakao_enabled: false } },
    ]);
    const asked = () => api.matching(/\/founder\/district-match$/).map((c) => (c.body as { ages: string[]; item: string | null }));
    const orderIs = (text: string | null) => waitFor(() => expect(document.querySelector('[data-pppp-impl="platform"]')!.getAttribute("data-order")).toBe(text), LOAD);
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "seongsu",
      target: { ages: ["20"], item: "cafe-coffee", itemLabel: "커피·음료", picks: PICKS } }));
    open("#/explore?track=platform&district=seongsu");
    render(<App />);
    await impl("platform");
    await orderIs("garosugil,seongsu");
    fireEvent.click(within(bar()).getByRole("button", { name: "가로수길" }));
    await waitFor(() => expect(current()).toEqual(["가로수길"]));
    await orderIs("garosugil,seongsu");
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    await impl("page");
    fireEvent.click(screen.getByRole("button", { name: "Platform" }));
    await impl("platform");
    await orderIs("garosugil,seongsu");
    expect(asked()).toMatchObject([{ ages: ["20"], item: "cafe-coffee" }]);
    fireEvent.click(await screen.findByRole("button", { name: /카페·디저트 창업/ }, LOAD));
    fireEvent.click(await screen.findByRole("radio", { name: /술집/ }));
    fireEvent.click(screen.getByRole("button", { name: "시작" }));
    await orderIs("바뀜 garosugil,seongsu");
    expect(asked().slice(1)).toMatchObject([{ ages: ["20"], item: null }]);
  });

  it("답하지 않고 왔거나 새로 여는 사람이 아니면 답의 순서를 부르지 않는다", async () => {
    for (const flow of [{ goal: "start", industryKey: "cafe" }, { goal: "move", industryKey: "cafe", homeDistrictId: "seongsu", target: { ages: ["20"] } }]) {
      const api = stub();
      window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, districtId: "seongsu", ...flow }));
      open("#/explore?track=platform&district=seongsu");
      const { unmount } = render(<App />);
      expect((await impl("platform")).getAttribute("data-order")).toBeNull();
      expect(api.count(/district-match/)).toBe(0);
      unmount();
    }
  });

  it("지도에서 「내 사업」 업종을 바꾸면, 흐름에서 답한 앞 업종의 파는 것은 희망서에 넣지 않는다", async () => {
    installFetchStub([
      { match: /\/ai\/industries$/, body: { industries: [
        { key: "cafe", label: "카페·디저트", input: "카페", model_label: "카페", fit_unavailable_reason: null },
        { key: "bar", label: "술집", input: "주점", model_label: null, fit_unavailable_reason: "추천 모델이 다루지 않는 업종" }] } },
      { match: /\/commercial-districts$/, body: [district("seongsu", { name: "성수동 카페거리", gu: "성동구" })] },
      { match: /\/auth\/providers$/, body: { google_client_id: null, naver_enabled: false, kakao_enabled: false } },
    ]);
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "seongsu", target: { item: "cafe-coffee", itemLabel: "커피·음료" } }));
    open("#/explore?track=platform&district=seongsu");
    render(<App />);
    await impl("platform");
    fireEvent.click(await screen.findByRole("button", { name: /카페·디저트 창업/ }, LOAD));
    fireEvent.click(await screen.findByRole("radio", { name: /술집/ }));
    fireEvent.click(screen.getByRole("button", { name: "시작" }));
    fireEvent.click(screen.getByRole("button", { name: "Proposal" }));
    await proposalOf("seongsu");
    const field = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;
    fireEvent.change(field("건물·주소"), { target: { value: "합성빌딩" } });
    fireEvent.change(field("층"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    await waitFor(() => expect(field("업종").value).toBe("술집"));
    expect(field("주로 파는 것").value).toBe("");
  });
});
