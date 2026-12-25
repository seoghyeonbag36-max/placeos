import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { WorkspaceApp } from "@/App";
import VisitorFeedback from "@/components/VisitorFeedback";
import { saveToken, clearToken } from "@/lib/session";
const App = () => <WorkspaceApp token="jwt.test.token" initialBusiness={{ status: "browsing" }} />;
import { installNaverStub, removeNaverStub, type NaverStub } from "@/test/naverStub";
import { installFetchStub, type ApiCall } from "@/test/fetchStub";
import { buildings, district, postings, rentHeatmap, simulateResult } from "@/test/fixtures";
import { goToStep } from "@/test/planSteps";

/** Page 에서 건물을 고른 뒤 「이 자리로 입점 희망서 쓰기」까지 — 한 페이지씩(2026-11-30) · D2: 주 버튼은 Proposal 로 잇는다 */
async function reviewFromPage() {
  await goToStep("이 자리로 정할까요?");
  fireEvent.click(screen.getByRole("button", { name: "이 자리로 입점 희망서 쓰기" }));
  await screen.findByRole("region", { name: "입점 희망서" }, TAB_LOAD);
}
/** 레일의 Plan — Proposal 의 끝(또는 레일)으로 연다. 넘어온 자리는 같이 쓴다 */
async function openPlan() {
  fireEvent.click(screen.getByRole("button", { name: "Plan" }));
  await screen.findByRole("region", { name: "입점 계산" }, TAB_LOAD);
}

vi.mock("@/lib/naverMap", () => ({ loadNaverMaps: () => Promise.resolve(), describeNaverMapError: String }));
// 2026-12-01 — Plan 은 화면에서만 숨겼다(lib/screenFlags). 이 파일은 숨긴 계산 화면 · 인계의 코드를 계속 검증하므로 설정을 켠 채 돈다.
//   기본(숨김) 화면은 src/ppppScreens.test.tsx · src/planHidden.test.tsx 가 본다.
vi.mock("@/lib/screenFlags", async () => (await import("@/test/planOnScreen")).planOnScreen);

let naver: NaverStub;
beforeEach(() => { naver = installNaverStub(); saveToken("jwt.test.token"); });
afterEach(() => { cleanup(); removeNaverStub(); clearToken(); });

function mount(matched: boolean) {
  const units = postings("garosugil", 2).map((u, i) => ({ ...u, id: matched && i === 1 ? "vu-g1" : `other-${i}` }));
  const api = installFetchStub([
    { match: /program\/campaigns$/, body: [] },
    { match: /commercial-districts$/, body: [district("garosugil", { name: "가로수길" })] },
    { match: /heatmap\/buildings\?/, body: buildings([{ id: "g1", name: "검토 건물", status: "empty" }]) },
    { match: /heatmap\/rent\?/, body: rentHeatmap("garosugil") },
    { match: /garosugil\/postings$/, body: units },
    { match: /ai\/simulate-revenue$/, body: (_m: RegExpExecArray, call: ApiCall) => {
      const input = call.body as { district_id: string; unit_id: string };
      return simulateResult(input.district_id, input.unit_id);
    } },
  ]);
  render(<App />);
  return api;
}

// ⚠ Page 화면은 lazy 청크 + 지도 로더 + API 를 거쳐야 목록이 선다. 전체 병렬 실행
//   부하에서는 findBy 기본 1초를 넘겨 스켈레톤이 떠 있는 채 실패했다(2026-09-13, 2회 중 1회).
//   첫 대기에만 여유를 준다 — 이후 단계는 이미 로드된 화면이라 기본값으로 충분하다.
const FIRST_LOAD = { timeout: 5000 };
// 트랙 화면(Platform·Posting·Program)은 2026-09-13 부터 lazy 청크다 — 탭을 처음 누르면 청크 변환·로드가
// 끼어든다. 부하가 걸린 PC 에서 5초를 넘겨 폴백("화면 불러오는 중…")이 떠 있는 채 실패했다(09-13 실측).
const TAB_LOAD = { timeout: 20000 };
// 여러 트랙 청크를 한 테스트에서 차례로 여는 묶음은 테스트 한도도 그만큼 준다. 기다림(TAB_LOAD)은
// 20초인데 테스트 기본 한도가 5초라, 세 화면을 연달아 여는 테스트가 판정 전에 잘렸다(09-13).
const MULTI_TAB = { timeout: 60000 };

describe("App — 화면 탭과 지도 셸 (2026-09-13)", MULTI_TAB, () => {
  it("패널 머리에는 PlaceOS 로고와 「의견 보내기」·「계정」, 그 아래 화면 탭 넷(2026-11-29)이 있다 — 서울·거점 탭도 보고서 단추도 없다", async () => {
    mount(true);
    // 메뉴 자리는 2026-12-24 에 왼쪽 세로 레일에서 패널 위쪽 탭으로 옮겼다(docs/decision-panel-tabs-stage-2026-12-24.md)
    const dock = screen.getByRole("navigation", { name: "주요 화면" });
    expect(dock.textContent).toContain("PlaceOS");
    expect(dock.textContent).not.toMatch(/SpaceOS/);
    // 버튼 글자는 트랙 이름뿐이다 — 이름 밑 작은 글(지금 고른 상권·건물·남은 칸)은 버튼 밖에 있고 설명(aria-describedby)으로 잇는다
    const tracks = Array.from(dock.querySelectorAll("button[data-track]")).map((b) => b.textContent);
    // 탭 순서(2026-09-26 · 2026-11-29 사용자 지시로 넷 — Proposal(입점 희망서) 새로 · 계산은 이름만 Plan)
    expect(tracks).toEqual(["Platform", "Page", "Proposal", "Plan"]);
    // 의견 보내기·계정은 로고 줄 오른쪽에 있다. 「상권 분석 보고서」 단추는 2026-11-22 에 지웠다(PPPP 보고서는 뺀다).
    const labels = Array.from(dock.querySelectorAll("button")).map((b) => b.textContent);
    expect(labels).toEqual(["의견 보내기", "계정", ...tracks]);
    expect(screen.queryByRole("button", { name: "상권 분석 보고서" })).toBeNull();
    expect(screen.queryByRole("button", { name: "서울" })).toBeNull();
    expect(screen.queryByRole("button", { name: "거점" })).toBeNull();
    // 맨 앞 탭과 첫 화면은 같은 트랙이다(2026-09-26) — 어긋나면 여기가 운다.
    expect(screen.getByRole("button", { name: "Platform" }).getAttribute("aria-current")).toBe("page");
    await screen.findByRole("complementary", { name: "상권 정체성" }, TAB_LOAD);
  });

  it("Platform 은 지도 위 패널로, Proposal · Plan 은 한 페이지씩 화면으로 뜬다 — 지도 하나를 Platform · Page · Proposal 이 같이 쓰고(2026-12-25), Plan 에서만 숨는다", async () => {
    mount(true);
    // 첫 화면이 Platform 이라(2026-09-26) Page 는 눌러서 연다
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    await screen.findByRole("button", { name: "검토 건물 후보 저장" }, TAB_LOAD);
    const map = naver.map();
    expect(map).not.toBeNull();
    const host = () => document.querySelector(".maphost")!;
    // Platform — 패널은 지도 호스트 안에 뜨고 지도는 켜져 있다
    fireEvent.click(screen.getByRole("button", { name: "Platform" }));
    const aside = await screen.findByRole("complementary", { name: "상권 정체성" }, TAB_LOAD);
    expect(aside.closest(".maphost")).not.toBeNull();
    expect(host().classList.contains("is-hidden")).toBe(false);
    // Proposal · Plan — 제 패널(.steppage)은 지도 밖에 선다. Proposal 은 그 옆에 같은 지도를 보이고(지도 셸의 패널은 걷는다), Plan 은 숨긴다(지우지 않는다)
    for (const [tab, label, hidden] of [["Proposal", "입점 희망서", false], ["Plan", "입점 계산", true]] as const) {
      fireEvent.click(screen.getByRole("button", { name: tab }));
      const page = await screen.findByRole("region", { name: label }, TAB_LOAD);
      expect(page.closest(".steppage")).not.toBeNull();
      expect(page.closest(".maphost")).toBeNull();
      expect(screen.queryByRole("complementary", { name: label })).toBeNull();
      expect(host().classList.contains("is-hidden"), tab).toBe(hidden);
      expect(document.querySelector<HTMLElement>(".mh-panel")!.hidden, tab).toBe(!hidden);
      expect(naver.map()).toBe(map);
    }
    // 탭 넷은 그대로 — Page 로 돌아오면 같은 지도다
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    await screen.findByRole("button", { name: "검토 건물 후보 저장" }, TAB_LOAD);
    expect(host().classList.contains("is-hidden")).toBe(false);
    expect(document.querySelector<HTMLElement>(".mh-panel")!.hidden).toBe(false);
    expect(naver.map()).toBe(map);
  });

  it("「내 사업」 칩은 고르는 화면(Platform · Page)에만 뜨고, 적는 화면(Proposal · Plan)에는 없다(2026-11-30)", async () => {
    mount(true);
    const chip = () => document.querySelector(".biz-chip");
    await screen.findByRole("complementary", { name: "상권 정체성" }, TAB_LOAD);
    expect(chip()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    await screen.findByRole("button", { name: "검토 건물 후보 저장" }, TAB_LOAD);
    expect(chip()).not.toBeNull();
    for (const [tab, label] of [["Proposal", "입점 희망서"], ["Plan", "입점 계산"]] as const) {
      fireEvent.click(screen.getByRole("button", { name: tab }));
      await screen.findByRole("region", { name: label }, TAB_LOAD);
      expect(chip(), tab).toBeNull();
    }
    fireEvent.click(screen.getByRole("button", { name: "Platform" }));
    await screen.findByRole("complementary", { name: "상권 정체성" }, TAB_LOAD);
    expect(chip()).not.toBeNull();
    // 「입점 준비」(후보 3곳 비교)는 없어졌다 — Page 의 「후보 비교」 단계가 대신한다
    expect(screen.queryByText(/입점 준비/)).toBeNull();
  });

  it("Page 에서 고른 상권을 Plan 도 같이 본다 — Plan 에는 상권 고르기가 없다(2026-11-29 왼쪽 입력 칸 제거)", async () => {
    const api = installFetchStub([
      { match: /commercial-districts$/, body: [district("garosugil", { name: "가로수길" }), district("yeonnam", { name: "연남동" })] },
      { match: /heatmap\/buildings\?district=yeonnam/, body: buildings([{ id: "y1", name: "연남 건물", status: "empty" }]) },
      { match: /heatmap\/buildings\?/, body: buildings([{ id: "g1", name: "검토 건물", status: "empty" }]) },
      { match: /postings$/, body: [] },
    ]);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    const hub = await screen.findByRole("combobox", { name: "상권 선택" }, TAB_LOAD) as HTMLSelectElement;
    await waitFor(() => expect(hub.querySelectorAll("option").length).toBeGreaterThan(1));
    fireEvent.change(hub, { target: { value: "yeonnam" } });
    expect(await screen.findByText("연남 건물", {}, TAB_LOAD)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Plan" }));
    await screen.findByRole("region", { name: "입점 계산" }, TAB_LOAD);
    await waitFor(() => expect(api.count(/yeonnam\/postings$/)).toBeGreaterThan(0));
    expect(api.count(/garosugil\/postings$/)).toBe(0);
    expect(screen.queryByRole("combobox", { name: "상권 선택" })).toBeNull();
  });

  it("머리 줄 「의견 보내기」가 「계정」 바로 앞에서 의견창을 열고, 닫으면(× · Esc) 초점이 그 버튼으로 돌아온다 (2026-11-08)", async () => {
    mount(true);
    render(<VisitorFeedback />);
    await screen.findByRole("complementary", { name: "상권 정체성" }, TAB_LOAD);
    const rail = screen.getByRole("navigation", { name: "주요 화면" });
    const button = within(rail).getByRole("button", { name: "의견 보내기" });
    expect(button.nextElementSibling).toBe(within(rail).getByRole("button", { name: "계정" }));
    const panel = () => screen.queryByRole("region", { name: "PlaceOS 의견 보내기" });
    expect(panel()).toBeNull();

    fireEvent.click(button);
    expect(panel()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "의견창 닫기" }));
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button);

    fireEvent.click(button);
    expect(panel()).not.toBeNull();
    fireEvent.keyDown(panel()!, { key: "Escape" });
    expect(panel()).toBeNull();
    // 같은 Esc 에 뒤의 Platform 패널이 접히면 접힌 패널이 초점을 가져간다 — 의견창이 열려 있는 동안은 접지 않는다
    expect(screen.getByRole("complementary", { name: "상권 정체성" })).toBeTruthy();
    expect(document.activeElement).toBe(button);
  });
});

/** 화면설계서 2판 인계 표 — PL-05(Platform → Page) · PS-06 · PR-07(Posting). */
describe("App — 트랙 간 인계 (화면설계서 2판)", MULTI_TAB, () => {
  it("상단 기능 구조에서 Platform → Page로 이동하고 자리 선택을 Posting에 인계한다", async () => {
    const api = mount(true);
    expect(await screen.findByText("Platform ▶ Page", {}, TAB_LOAD)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Page · 빈 자리" }));
    expect(await screen.findByText("Page ▶ Proposal", {}, TAB_LOAD)).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /^검토 건물 카페/ }, FIRST_LOAD));
    await reviewFromPage();
    expect(api.count(/simulate-revenue$/)).toBe(0);   // Proposal 은 계산하지 않는다 — 계산은 계약 이후 Plan 에서
    await openPlan();
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBe(1));
    expect(api.matching(/simulate-revenue$/)[0].body).toMatchObject({ district_id: "garosugil", unit_id: "vu-g1" });
    fireEvent.click(screen.getByRole("button", { name: "Page" }));   // 지도 없는 화면에는 단계 머리가 없다 — 탭으로 돌아간다(2026-11-30)
    await waitFor(() => expect(document.querySelector(".b-detail .b-name")?.textContent).toBe("검토 건물"));
  });

  it("PL-05 Platform 자리 카드의 「Page에서 이 건물 보기 →」가 Page 에서 그 건물 상세를 연다", async () => {
    installFetchStub([
      { match: /commercial-districts$/, body: [district("garosugil", { name: "가로수길" })] },
      { match: /heatmap\/buildings\?/, body: buildings([{ id: "g0", name: "다른 건물", status: "full" }, { id: "g1", name: "검토 건물", status: "empty" }]) },
      { match: /garosugil\/platform$/, body: {
        district_id: "garosugil",
        identity: null,
        openings: {
          // 테스트 전용 자리. unit_id 규약 vu-{건물 id} 로 Page 건물 g1 을 가리킨다.
          sites: [{ unit_id: "vu-g1", name: "검토 건물 자리", lat: 37.5202, lng: 127.0202, area_py: 30, floor: "1F",
            capacity: 2, vacancy_rate: 100, was: "카페", recommendations: [], matched_distance_m: null, distinct: null }],
          unit_count: 1, matched_count: 0, match_radius_m: 400, source: "테스트 fixture",
        },
      } },
    ]);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Platform" }));
    await screen.findByRole("complementary", { name: "상권 정체성" }, TAB_LOAD);
    await goToStep("어울리는 업종과 근거는요?");
    const title = await screen.findByText("어느 자리에 어떤 업소가 들어오면 좋나", {}, TAB_LOAD);
    fireEvent.click(title.closest("summary")!);
    fireEvent.click(screen.getByRole("button", { name: "검토 건물 자리 Page에서 이 건물 보기" }));

    expect(await screen.findByRole("heading", { level: 2, name: "이 건물의 어느 층이 비었어요?" }, TAB_LOAD)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Page" }).getAttribute("aria-current")).toBe("page");
    expect(document.querySelector(".b-detail .b-name")!.textContent).toBe("검토 건물");
  });

});

describe("App — Page에서 입점 검토", () => {
  it("주소의 Posting 대상이 바뀌면 이전 건물의 유닛과 계산을 재사용하지 않는다", async () => {
    const api = mount(true);
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    fireEvent.click(await screen.findByRole("button", { name: /^검토 건물 카페/ }, FIRST_LOAD));
    await reviewFromPage();
    await openPlan();
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBe(1));
    window.history.pushState(null, "", "#/explore?track=posting&district=garosugil&building=missing");
    fireEvent(window, new PopStateEvent("popstate"));
    await screen.findByText(/일치하는 입점 계산 유닛이 없습니다/);
    // 자리를 못 찾았으면 첫 단계의 「다음」이 잠긴다(2026-11-30 한 페이지씩)
    expect((document.querySelector(".stepflow-next") as HTMLButtonElement).disabled).toBe(true);
    expect(api.count(/simulate-revenue$/)).toBe(1);
  });

  it("다음 단계로 같은 지도와 상권을 이어가고, 브라우저 뒤로가기·앞으로가기로 단계를 복원한다", async () => {
    mount(true);
    await screen.findByRole("complementary", { name: "상권 정체성" }, TAB_LOAD);
    const map = naver.map();
    // Platform 의 마지막 단계 「빈 자리 찾기」가 Page 로 잇는다(한 페이지씩 · 2026-11-30)
    await goToStep("이 상권에서 빈 자리를 찾아볼까요?");
    fireEvent.click(screen.getByRole("button", { name: "빈 자리 찾기" }));
    await screen.findByRole("button", { name: /^검토 건물 카페/ }, FIRST_LOAD);
    expect(window.location.hash).toContain("track=page&district=garosugil");
    expect((document.querySelector(".stepflow-next") as HTMLButtonElement).disabled).toBe(true);   // 건물을 고르기 전에는 「이 건물 보기」가 잠긴다
    fireEvent.click(screen.getByRole("button", { name: /^검토 건물 카페/ }));
    await reviewFromPage();
    expect(window.location.hash).toContain("track=proposal&district=garosugil&building=g1");
    window.history.back();
    // 뒤로 가면 Page 의 마지막 단계(주소의 step)가 그 건물로 다시 선다 — 단계마다 기록이 남아 있다
    await waitFor(() => expect(screen.getByRole("button", { name: "Page" }).getAttribute("aria-current")).toBe("page"), { timeout: 5000 });
    expect((await screen.findByRole("heading", { level: 2, name: "이 자리로 정할까요?" }, FIRST_LOAD))).toBeTruthy();
    expect(screen.getAllByText(/^검토 건물/).length).toBeGreaterThan(0);
    window.history.forward();
    await waitFor(() => expect(screen.getByRole("button", { name: "Proposal" }).getAttribute("aria-current")).toBe("page"), { timeout: 5000 });
    expect(naver.map()).toBe(map);
  }, 20000);

  it("검증된 건물 유닛을 인계하고 Page 후보·검색·단일 지도를 보존한다", async () => {
    const api = mount(true);
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    fireEvent.click(await screen.findByRole("button", { name: "검토 건물 후보 저장" }, FIRST_LOAD));
    const districtRequests = api.count(/commercial-districts$/);
    fireEvent.change(screen.getByRole("textbox", { name: "건물 검색" }), { target: { value: "검토" } });
    fireEvent.click(screen.getByRole("button", { name: /^검토 건물 카페/ }));
    expect(api.count(/commercial-districts$/)).toBe(districtRequests);
    const map = naver.map();
    await reviewFromPage();
    await openPlan();
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBe(1));
    expect(api.matching(/simulate-revenue$/)[0].body).toMatchObject({ unit_id: "vu-g1", district_id: "garosugil" });
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    // 고른 건물이 남아 있으니 Page 는 「빈 층」 단계로 다시 선다 — 건물 목록 단계로 돌아가면 후보 · 검색이 그대로다
    expect(await screen.findByRole("heading", { level: 2, name: "이 건물의 어느 층이 비었어요?" }, FIRST_LOAD)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    expect(await screen.findByRole("button", { name: "검토 건물 후보 해제" })).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "건물 검색" }) as HTMLInputElement).value).toBe("검토");
    expect(naver.map()).toBe(map);
  });

  it("일치하는 유닛이 없으면 첫 자리를 자동 선택하거나 계산하지 않는다", async () => {
    const api = mount(false);
    fireEvent.click(screen.getByRole("button", { name: "Page" }));
    fireEvent.click(await screen.findByRole("button", { name: /^검토 건물 카페/ }, FIRST_LOAD));
    await reviewFromPage();
    await openPlan();
    expect(await screen.findByText(/일치하는 입점 계산 유닛이 없습니다/)).toBeTruthy();
    expect(api.count(/simulate-revenue$/)).toBe(0);
    // 자리를 못 찾았으면 첫 단계의 「다음」이 잠긴다(2026-11-30 한 페이지씩)
    expect((document.querySelector(".stepflow-next") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("combobox", { name: /계약한 자리/ }) as HTMLSelectElement).value).toBe("");
  });
});
