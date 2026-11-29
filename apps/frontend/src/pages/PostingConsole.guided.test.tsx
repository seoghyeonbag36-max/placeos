import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PostingConsole, { type PostingDraft } from "./PostingConsole";
import { installFetchStub, type ApiCall } from "@/test/fetchStub";
import { district, postings, simulateResult } from "@/test/fixtures";
import { goToStep, stepTitle } from "@/test/planSteps";

// Plan 은 **계약 이후** 서비스이고 지도 없이 한 페이지에 한 질문씩 넘어간다(2026-11-30 · 화면설계서 6판 6-1 · 사용자 승인).
// 단계(= 질문) 열한 개: 자리 → 분위기 → 3D 배치 → 공사 범위 → 메뉴 → 운영 → 계약 때 상의한 것(권리금) → 결과 → 결정 → 건물주에게 알릴 시설 → 안내서 PDF.
// 주변 업종 지도 · 찾아오는 길은 Page 로 옮겼고, 위험 확인 쪽 · 왼쪽 입력 칸은 없앴다(2026-11-29).
const STEP_TITLES = [
  "계약하신 자리가 맞나요?", "어떤 분위기로 꾸밀까요?", "가구를 직접 놓아 보세요", "공사는 어디까지 하세요?", "어떤 메뉴를 파세요?",
  "하루 장사는 어떻게 되나요?", "계약 때 건물주와 상의한 게 있나요?", "세 가지 방법으로 계산했어요", "어느 쪽으로 정할까요?",
  "건물 안에서 옮기거나 바꾸는 게 있나요?", "건물주가 미리 알도록 건네세요",
];
const RESULT = "세 가지 방법으로 계산했어요";
const PREM = "계약 때 건물주와 상의한 게 있나요?";

function installApi(empty = false) {
  return installFetchStub([
    { match: /commercial-districts$/, body: [district("garosugil")] },
    { match: /commercial-districts\/([^/]+)\/postings$/, body: (m: RegExpExecArray) => empty ? [] : postings(m[1], 2) },
    { match: /simulate-revenue$/, body: (_m: RegExpExecArray, call: ApiCall) => {
      const input = call.body as { district_id: string; unit_id: string };
      return simulateResult(input.district_id, input.unit_id);
    } },
  ]);
}
const heading = () => stepTitle();

afterEach(() => { window.history.replaceState(null, "", "#/explore?track=posting"); });

describe("한 페이지씩 비용 검토", () => {
  it("열한 단계가 이 순서로 이어지고 첫 화면은 「계약하신 자리가 맞나요?」다 — 지도 · 왼쪽 입력 칸 · 쪽 목록이 없다", async () => {
    const api = installApi();
    render(<PostingConsole drafts={new Map()} districtId="garosugil" />);
    expect(heading()).toBe(STEP_TITLES[0]);
    expect(screen.getByRole("list", { name: "입점 계산 진행" }).querySelectorAll("li").length).toBe(STEP_TITLES.length);
    expect(screen.getByText("1 / 11")).toBeTruthy();
    // 옛 쪽 이름 · 쪽 목록(탭)이 없다
    expect(screen.queryByRole("navigation", { name: "비용 검토" })).toBeNull();
    for (const gone of ["주변 업종 지도", "찾아오는 길", "위험 확인", "매칭 · 계약 현황", "입점 희망서 제출", "시뮬레이션 결과", "비용 비교 및 결정"]) {
      expect(screen.queryByRole("button", { name: gone }), gone).toBeNull();
    }
    expect(screen.queryByText("1. 자리와 업종 선택")).toBeNull();
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBe(1));
    for (let i = 1; i < STEP_TITLES.length; i++) {
      await goToStep(STEP_TITLES[i]);
      expect(heading()).toBe(STEP_TITLES[i]);
      expect(screen.getByText(`${i + 1} / 11`)).toBeTruthy();
    }
    // 위험 확인 결과 · 건물주 매물(보낼 곳) · 교통 조회를 부르지 않는다 — 건물주에게는 안내서 PDF 를 창업자가 직접 건넨다
    expect(screen.queryByRole("region", { name: "위험 확인 결과" })).toBeNull();
    expect(api.count(/\/direct\/listings/)).toBe(0);
    expect(api.count(/travel\/access$/)).toBe(0);
  });

  it("자리 목록이 비면 「다음」이 잠기고 이유를 말한다 — 임의의 자리로 계산하지 않는다", async () => {
    const api = installApi(true);
    render(<PostingConsole drafts={new Map()} districtId="garosugil" />);
    await waitFor(() => expect(api.count(/garosugil\/postings$/)).toBe(1));
    const next = document.querySelector(".stepflow-next") as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    expect(screen.getByText("계약한 자리를 골라 주세요")).toBeTruthy();
    fireEvent.click(next);
    expect(heading()).toBe(STEP_TITLES[0]);
    expect(api.count(/simulate-revenue$/)).toBe(0);
  });

  it("다시 조회한 목록에 자리가 없으면 보관한 계산을 걷고 첫 단계로 연다", async () => {
    const firstApi = installApi();
    const drafts = new Map<string, PostingDraft>();
    const first = render(<PostingConsole drafts={drafts} districtId="garosugil" />);
    await waitFor(() => expect(firstApi.count(/simulate-revenue$/)).toBe(1));
    await waitFor(() => expect([...drafts.values()][0].calculation).not.toBeNull());
    await goToStep(RESULT);
    first.unmount();
    const emptyApi = installApi(true);
    render(<PostingConsole drafts={drafts} districtId="garosugil" />);
    await waitFor(() => expect([...drafts.values()][0].calculation).toBeNull());
    await waitFor(() => expect(heading()).toBe(STEP_TITLES[0]));
    expect(screen.queryByText("전제(0)")).toBeNull();
    expect(emptyApi.count(/simulate-revenue$/)).toBe(0);
  });

  it("계산 결과는 「세 가지 방법으로 계산했어요」에 바로 나온다 — 검증 리포트 · 계산 결과 탭은 없다", async () => {
    const api = installApi();
    render(<PostingConsole drafts={new Map()} districtId="garosugil" />);
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBe(1));
    expect(screen.queryByRole("button", { name: "검증 리포트" })).toBeNull();
    expect(screen.queryByRole("button", { name: "계산 결과" })).toBeNull();
    await goToStep(RESULT);
    expect(await screen.findByText("전제(0)")).toBeTruthy();
    // 이 계산의 바탕(인테리어 · 메뉴 · 계약 조건)과 세 가격대 비용 · 회수기간만 — 결론(Verdict) · 저장 버튼은 다음 단계다
    expect(screen.getByRole("region", { name: "이 시뮬레이션의 바탕" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "세 가격대의 비용과 회수기간" })).toBeTruthy();
    expect(screen.queryByText("계약한 이 자리, 어떤 비용과 전략으로 열까요?")).toBeNull();
  });

  it("인테리어에서 정한 가격대 방향이 결과의 세 가격대 중 하나에 표시로 붙는다", async () => {
    const api = installApi();
    render(<PostingConsole drafts={new Map()} districtId="garosugil" />);
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBe(1));
    await goToStep("어떤 분위기로 꾸밀까요?");
    // 가격대 방향을 이 단계에서 고른다(기본값 가성비) — 「고급화」로 바꾸면 그 카드에 표시가 붙는다
    fireEvent.change(screen.getByLabelText(/가격대 방향/), { target: { value: "고급화" } });
    await goToStep(RESULT);
    await screen.findByText("전제(0)");
    const basis = screen.getByRole("region", { name: "이 시뮬레이션의 바탕" });
    expect(basis.textContent).toContain("가격대 방향 고급화");
    const marks = [...document.querySelectorAll(".tier .tmine")];
    expect(marks.map((m) => m.textContent)).toEqual(["내 인테리어 방향"]);
    expect(marks[0].closest(".tier")?.textContent).toContain("고급화");
  });

  it("메뉴 · 운영 단계에서 적은 값이 결과의 바탕과 본전 판매량에 이어진다", async () => {
    const api = installApi();
    render(<PostingConsole drafts={new Map()} districtId="garosugil" />);
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBe(1));
    await goToStep("어떤 메뉴를 파세요?");
    const menu = within(screen.getByRole("region", { name: "메뉴로 본 손익분기" }));
    fireEvent.change(menu.getByLabelText("메뉴 1 판매가"), { target: { value: "5000" } });
    fireEvent.change(menu.getByLabelText("메뉴 1 원가"), { target: { value: "1500" } });
    await goToStep("하루 장사는 어떻게 되나요?");
    fireEvent.change(menu.getByLabelText(/월 영업일/), { target: { value: "25" } });
    // 고정비는 세 칸(인건비 · 관리비·공과금 · 기타)을 모두 채워야 계산한다 — 빈칸을 0 으로 보지 않는다(2026-11-26)
    fireEvent.change(menu.getByLabelText(/^인건비/), { target: { value: "0" } });
    fireEvent.change(menu.getByLabelText(/관리비/), { target: { value: "0" } });
    fireEvent.change(menu.getByLabelText(/기타 월 고정비/), { target: { value: "0" } });
    expect(screen.getByRole("region", { name: "메뉴로 본 손익분기" }).textContent).toContain("평균 객단가 5,000원 · 평균 원가율 30.0%");
    expect(menu.getByText(/팔면 본전/)).toBeTruthy();
    expect(menu.getByRole("table", { name: /추정 월매출/ })).toBeTruthy();
    // 메뉴 단계에는 운영 칸이, 운영 단계에는 메뉴 표가 보이지 않는다(한 단계 한 질문) — 같은 컴포넌트가 단계에 맞는 부분만 보인다
    expect(screen.queryByLabelText("메뉴 1 판매가")).toBeNull();
    await goToStep(RESULT);
    const basis = screen.getByRole("region", { name: "이 시뮬레이션의 바탕" });
    expect(basis.textContent).toContain("평균 객단가 5,000원");
    expect(basis.textContent).toMatch(/하루 .*개.* 팔면 본전/);
  });

  it("「비용 비교 및 결정」에서 건물주에게 알리는 쪽으로 이어진다 — 입점 희망서로 넘기는 버튼은 없다", async () => {
    const api = installApi();
    render(<PostingConsole drafts={new Map()} districtId="garosugil" />);
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBe(1));
    await goToStep("어느 쪽으로 정할까요?");
    expect(screen.getByText("계약한 이 자리, 어떤 비용과 전략으로 열까요?")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /입점 희망서 (쓰기|제출)/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "매칭 · 계약 현황" })).toBeNull();
    expect(api.count(/\/direct\/listings/)).toBe(0);
    const next = document.querySelector(".stepflow-next") as HTMLButtonElement;
    expect(next.textContent).toBe("정했어요 · 건물주에게 알리기");
    fireEvent.click(next);
    expect(heading()).toBe(STEP_TITLES[9]);
    // 시설 단계에는 설비 · 공사 표시만, 안내서 PDF 버튼은 마지막 단계에
    expect(screen.getByRole("checkbox", { name: "배기(후드·덕트)" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /건물주 공유 PDF 파일 작성/ })).toBeNull();
    fireEvent.click(document.querySelector(".stepflow-next")!);
    expect(heading()).toBe(STEP_TITLES[10]);
    expect(screen.getByRole("button", { name: /건물주 공유 PDF 파일 작성/ })).toBeTruthy();
    // 마지막 단계는 본문의 PDF 버튼이 대신한다 — 하단 「다음」은 없다
    expect(document.querySelector(".stepflow-next")).toBeNull();
  });

  it("Plan 의 「업종」을 바꾸면 상권 맞춤 인테리어의 공간 키워드가 그 업종 기본값으로 바뀐다", async () => {
    installApi();
    render(<PostingConsole drafts={new Map()} districtId="garosugil" />);
    const chips = () => [...document.querySelectorAll('[aria-label="공간 구성 키워드"] button[aria-pressed="true"]')].map((b) => b.textContent);
    // 업종 입력은 첫 단계(계약하신 자리)에 있다 — 거기서 바꾸고 분위기 단계로 간다
    await waitFor(() => expect((screen.getByRole("combobox", { name: /계약한 자리/ }) as HTMLSelectElement).options.length).toBeGreaterThan(1));
    fireEvent.change(screen.getByPlaceholderText("예: 카페 (비우면 자리 기본값)"), { target: { value: "카페" } });
    await goToStep("어떤 분위기로 꾸밀까요?");
    await waitFor(() => expect(chips()).toEqual(["#창가자리", "#초록 식물", "#노트북석", "#우드톤"]), { timeout: 2000 });
    fireEvent.click(screen.getByRole("button", { name: /1단계 .*로 돌아가기/ }));
    fireEvent.change(screen.getByPlaceholderText("예: 카페 (비우면 자리 기본값)"), { target: { value: "의류" } });
    await goToStep("어떤 분위기로 꾸밀까요?");
    await waitFor(() => expect(chips()).toEqual(["#포토존", "#갤러리", "#미니멀", "#무채색"]), { timeout: 2000 });
  });

  it("권리금을 넣고 넘어가면 그 값으로 다시 계산해 결과에 싣는다 — 대기 중인 자동 계산을 기다리지 않는다", async () => {
    const api = installApi();
    render(<PostingConsole drafts={new Map()} districtId="garosugil" />);
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBe(1));
    await goToStep(PREM);
    fireEvent.change(screen.getByPlaceholderText("만원 — 비우면 0 전제"), { target: { value: "300" } });
    fireEvent.click(document.querySelector(".stepflow-next")!);
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBeGreaterThanOrEqual(2), { timeout: 3000 });
    expect(heading()).toBe(RESULT);
    expect(api.matching(/simulate-revenue$/).slice(-1)[0].body).toMatchObject({ prem: 300 });
    expect(await screen.findByText(/권리금 300만원/)).toBeTruthy();
  });

  it("단계마다 주소에 step 이 남고, 뒤로가기가 앞 단계로 간다 · 진행 막대로 앞 단계에 돌아가도 입력이 남는다", async () => {
    installApi();
    window.history.replaceState(null, "", "#/explore?track=posting&district=garosugil");
    render(<PostingConsole drafts={new Map()} districtId="garosugil" />);
    await goToStep(PREM);
    expect(window.location.hash).toContain("track=posting&district=garosugil&step=7");
    fireEvent.change(screen.getByPlaceholderText("만원 — 비우면 0 전제"), { target: { value: "200" } });
    // 브라우저 뒤로가기(popstate) — 주소의 step 을 따라간다
    window.history.pushState(null, "", "#/explore?track=posting&district=garosugil&step=5");
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    await waitFor(() => expect(heading()).toBe(STEP_TITLES[4]));
    // 앞으로 돌아가도 적은 값은 그대로다
    await goToStep(PREM);
    expect((screen.getByPlaceholderText("만원 — 비우면 0 전제") as HTMLInputElement).value).toBe("200");
    // 첫 단계로 돌아가면 step 을 뗀다
    fireEvent.click(screen.getByRole("button", { name: /1단계 .*로 돌아가기/ }));
    expect(window.location.hash).not.toContain("step=");
  });

  it("계산한 뒤 트랙을 떠났다 돌아와도 단계 · 입력 · 결과를 이어서 연다", async () => {
    const api = installApi();
    const drafts = new Map<string, PostingDraft>();
    let view = render(<PostingConsole drafts={drafts} districtId="garosugil" />);
    await waitFor(() => expect(api.count(/simulate-revenue$/)).toBe(1));
    await goToStep(PREM);
    fireEvent.change(screen.getByPlaceholderText("만원 — 비우면 0 전제"), { target: { value: "200" } });
    await goToStep(RESULT);
    expect(await screen.findByText(/권리금 200만원/)).toBeTruthy();
    view.unmount();
    await act(async () => { view = render(<PostingConsole drafts={drafts} districtId="garosugil" />); });
    await waitFor(() => expect(api.count(/postings$/)).toBe(2));
    expect(heading()).toBe(RESULT);
    expect(screen.getByText(/권리금 200만원/)).toBeTruthy();
    // 이어 열 때 다시 계산하지 않는다 — 첫 자동 계산 1 + 권리금 200 계산 1
    expect(api.count(/simulate-revenue$/)).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: /7단계 .*로 돌아가기/ }));
    expect((screen.getByPlaceholderText("만원 — 비우면 0 전제") as HTMLInputElement).value).toBe("200");
  });

  it("저장한 초안의 옛 쪽 이름을 가까운 단계로 옮겨 열고, 없어진 쪽은 첫 단계로 연다", async () => {
    installApi();
    const drafts = new Map<string, PostingDraft>();
    const first = render(<PostingConsole drafts={drafts} districtId="garosugil" />);
    await waitFor(() => expect([...drafts.values()][0]?.calculation).toBeTruthy());
    first.unmount();
    const [key, saved] = [...drafts.entries()][0];
    const cases: [string, string][] = [["interior", STEP_TITLES[1]], ["input", STEP_TITLES[7]], ["share", STEP_TITLES[9]], ["menu", STEP_TITLES[4]], ["decide", STEP_TITLES[8]],
      ["report", STEP_TITLES[0]], ["program", STEP_TITLES[0]], ["match", STEP_TITLES[0]], ["submit", STEP_TITLES[0]], ["nearby", STEP_TITLES[0]], ["access", STEP_TITLES[0]], ["risk", STEP_TITLES[0]],
      ["모르는 쪽", STEP_TITLES[0]]];
    for (const [old, title] of cases) {
      window.history.replaceState(null, "", "#/explore?track=posting");
      drafts.set(key, { ...saved, page: old });
      const view = render(<PostingConsole drafts={drafts} districtId="garosugil" />);
      expect(heading(), old).toBe(title);
      view.unmount();
    }
  });
});
