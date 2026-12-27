/**
 * PostingConsole(「Posting」 탭) 회귀 그물 — 지도가 없는 탭의 API 배선을 본다.
 *
 * 이 화면은 세 단계가 사슬로 이어진다: 거점 목록 → 그 거점의 실측 공실 자리 → 시뮬레이션.
 * 한 고리만 끊겨도 화면은 "자리를 고르면 계산한다" 를 띄운 채 조용히 멈추므로, **부른 경로와 순서**를 여기서 못 박는다.
 * (2026-11-29 왼쪽 입력 칸을 없애면서 자리를 고르면 묻던 GNN 업종 추천 · 화면 안 상권 고르기도 빠졌다 — 상권은 App 이 공유해 내려 준다.)
 *
 * 보는 것 셋:
 *   1. 거점을 바꾸면 이전 거점의 자리·결과가 남지 않는가
 *   2. 마운트가 부르는 API 경로가 기대와 맞는가
 *   3. 자리가 없을 때 / 있을 때 각각 무엇을 그리는가
 */
import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import PostingConsole from "@/pages/PostingConsole";
import { installFetchStub, type FetchStub } from "@/test/fetchStub";
import { district, postings, simulateResult } from "@/test/fixtures";
import { goToStep } from "@/test/planSteps";

const HUBS = [
  district("garosugil", { name: "가로수길" }),
  district("yeonnam", { name: "연남동", gu: "마포구" }),
  // 실측 공실 인벤토리가 아직 없는 거점 — /postings 가 빈 배열로 온다.
  district("banpo", { name: "반포", gu: "서초구" }),
];

let api: FetchStub;
let view: ReturnType<typeof render>;
/** 네 트랙이 공유하는 상권을 바꾼다 — App 이 districtId 를 내려 준다 */
const changeDistrict = (id: string) => view.rerender(<PostingConsole districtId={id} onDistrictChange={() => {}} />);

function mount() {
  api = installFetchStub([
    { match: /\/api\/v1\/commercial-districts$/, body: HUBS },
    { match: /\/api\/v1\/commercial-districts\/garosugil\/postings$/, body: postings("garosugil", 2) },
    { match: /\/api\/v1\/commercial-districts\/yeonnam\/postings$/, body: postings("yeonnam", 1) },
    { match: /\/api\/v1\/commercial-districts\/banpo\/postings$/, body: [] },
    {
      match: /\/api\/v1\/ai\/simulate-revenue$/,
      body: (_m: RegExpExecArray) => simulateResult("garosugil", "garosugil-u1"),
    },
  ]);
  view = render(<PostingConsole districtId="garosugil" onDistrictChange={() => {}} />);
  return view;
}

beforeEach(() => { mount(); });

const unitSelect = () => screen.getByRole("combobox", { name: /계약한 자리/ }) as HTMLSelectElement;
/** 결과 쪽 3-Tier 카드 영역. "가성비" 같은 라벨은 입력 폼(전략 select)에도 있어 좁혀 본다. */
const tierPanel = () => document.querySelector(".tiers") as HTMLElement;

describe("PostingConsole — API 경로", () => {
  it("마운트하면 목록 → 그 거점의 실측 자리 → 시뮬레이션 순으로 부른다", async () => {
    await waitFor(() => expect(api.count(/\/ai\/simulate-revenue$/)).toBe(1));

    // 업종 메타데이터 · 「메뉴 설정」 업종 평균(/ai/menu-benchmarks)과 마지막 쪽 「입점 희망서 제출」의 건물주 매물(/direct/ · 2026-11-22 · 11-26 순서)은 독립 호출이다. 자리 계산의 의존 순서만 고정한다.
    expect(api.urls().filter((u) => !u.endsWith("/ai/industry-details") && !u.endsWith("/ai/menu-benchmarks") && !u.includes("/api/v1/direct/")).slice(0, 2)).toEqual([
      "GET /api/v1/commercial-districts",
      "GET /api/v1/commercial-districts/garosugil/postings",
    ]);
    // 자리가 잡히면 **입력 없이** 한 번 돌려 빈 화면을 만들지 않는다.
    // 이때 권리금(prem)은 보내지 않는다 — 안 보낸 것과 0 을 보낸 것은 다른 정보다.
    const sim = api.matching(/\/ai\/simulate-revenue$/)[0];
    expect(sim.method).toBe("POST");
    expect(sim.body).toMatchObject({ district_id: "garosugil", unit_id: "garosugil-u1" });
    expect((sim.body as Record<string, unknown>).prem).toBeUndefined();
  });

  it("자리를 골라도 GNN 업종 추천을 묻지 않는다 — 업종 칩이 있던 왼쪽 입력 칸을 없앴다(2026-11-29)", async () => {
    await waitFor(() => expect(api.count(/\/ai\/simulate-revenue$/)).toBe(1));
    expect(api.count(/\/ai\/recommend-industry$/)).toBe(0);
  });
});

describe("PostingConsole — 거점 전환", () => {
  it("공유 상권이 바뀌면 새 거점의 자리를 부르고 이전 거점의 자리가 남지 않는다", async () => {
    await waitFor(() => expect(api.count(/garosugil\/postings$/)).toBe(1));
    // 요청 수가 아니라 **그려진 목록**을 기다린다 — 요청은 부르는 순간 세지고 응답 처리 · 렌더는 그 뒤다.
    // 2026-11-26 main CI 에서 이 줄이 바로 읽다 깨졌다(쪽이 늘어 한 번 그리는 일이 무거워진 뒤 · 응답 50ms 지연으로 재현).
    await waitFor(() => expect(within(unitSelect()).getByText(/garosugil 1번 자리/)).toBeTruthy());

    changeDistrict("yeonnam");

    await waitFor(() => expect(api.count(/yeonnam\/postings$/)).toBe(1));
    await waitFor(() =>
      expect(within(unitSelect()).getByText(/yeonnam 1번 자리/)).toBeTruthy());
    // 이전 거점의 자리가 목록에 남으면 다른 상권의 임대료로 계산하게 된다.
    expect(within(unitSelect()).queryByText(/garosugil/)).toBeNull();
    // 상권이 바뀌면 이 화면은 새로 서서(draftKey) 거점 목록도 다시 받는다 — 이전 상권의 자리 · 계산이 새 자리에 섞이지 않게 하는 쪽이다.
  });
});

describe("PostingConsole — 결과 패널", () => {
  it("자리가 있으면 세 전략과 입력 출처 배지를 그린다", async () => {
    await goToStep("세 가지 방법으로 계산했어요");
    await waitFor(() => expect(tierPanel()).not.toBeNull());
    const tiers = within(tierPanel());
    expect(tiers.getByText("고급화")).toBeTruthy();
    expect(tiers.getByText("가성비")).toBeTruthy();
    expect(tiers.getByText("기능중심")).toBeTruthy();
    // 순익이 양수라 회수기간이 정의된다 — "모른다"와 "안 된다"를 뭉개지 않는다.
    expect(tiers.getAllByText("14개월").length).toBe(3);
    // 권리금을 안 넣었으면 0 은 관측이 아니라 **전제**다 — 화면이 그 사실을 밝힌다.
    expect(screen.getByText("전제(0)")).toBeTruthy();
    expect(document.querySelector(".inputs")?.textContent).toContain("임대료실측");
    // ⚠ .badge 로 좁힌다 — 2026-09-13 부터 화면 머리(Verdict)의 "계산 경로" 근거도
    //   같은 문구를 쓴다. 여기서 보려는 것은 **결과 패널의 배지**다.
    expect(screen.getByText("기본 계산", { selector: ".badge" })).toBeTruthy();
  });

  /* 2026-09-13: 화면 머리를 공용 `Verdict` 로 바꿨다 — 그전에는 질문(h1)만 있고
     **답이 없었다**. Platform·Program 은 이미 결론 한 문장을 내는데 Posting 만
     안 냈다. 결론이 조용히 사라지면(예: 근거 배열만 남기고 verdict 를 비우면)
     화면은 여전히 멀쩡해 보이므로 여기서 못 박는다. */
  it("계산이 끝나면 화면 머리가 결론 한 문장으로 답한다", async () => {
    await goToStep("어느 쪽으로 정할까요?");
    const head = await screen.findByRole("banner");
    // ⚠ 근거 줄에도 "가성비"·"14개월"이 있으므로 **결론 문단 하나만** 본다.
    //   Verdict 의 결론은 `.vone` 이다(components/Verdict.tsx).
    await waitFor(() => expect(head.querySelector(".vone")?.textContent ?? "").toContain("14개월"));
    const one = head.querySelector(".vone")!.textContent!;
    // 질문만 던지고 마는 화면이 아니다 — 어느 전략으로 몇 개월인지 말한다.
    expect(one).toContain("가성비");
    expect(one).toContain("garosugil 1번 자리");
    // ⚠ 권리금 미입력은 **결론에 실린다.** 0 전제로 낸 회수기간을 실측처럼 읽으면
    //   그 숫자가 곧 거짓말이 된다.
    expect(one).toContain("권리금 0 을 전제");
    // 고객 요약에는 내부 출처 목록이 없고 결과 옆 실측·가정 배지는 유지한다.
    expect(head.querySelector(".vsrc")).toBeNull();
    expect(head.querySelector(".gs")).toBeNull();
    expect(document.querySelector(".inputs")?.textContent).toContain("임대료실측");
  });

  it("실측 자리가 0곳인 거점은 계산하지 않고 안내만 남긴다", async () => {
    // 첫 거점의 자동 계산까지 끝난 뒤에 센다 — 그 계산이 clear 뒤에 나가 0 건을 깨지 않게
    await waitFor(() => expect(api.count(/\/ai\/simulate-revenue$/)).toBe(1));
    api.clear();

    changeDistrict("banpo");

    await waitFor(() => expect(api.count(/banpo\/postings$/)).toBe(1));
    // 0곳 응답이 **처리된 뒤**의 화면(머리의 「자리가 없다」)을 기다린다 — 「자리를 고르면 계산한다」는 응답 전에도 뜬다.
    // 비지도(쪽 나눔 없이 전부 그리는) 렌더가 무거워 바쁜 CI 러너에서 기본 1초를 넘긴 적이 있다(2026-11-26) — 여유를 둔다
    await waitFor(() => expect(screen.getByText(/건물 단위 0곳/)).toBeTruthy(), { timeout: 3000 });
    expect(unitSelect().disabled).toBe(true);
    // 자리가 없으면 「다음」이 잠기고 이유를 말한다 — 계산 단계로 가지 못한다
    expect((document.querySelector(".stepflow-next") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("계약한 자리를 골라 주세요")).toBeTruthy();
    expect(tierPanel()).toBeNull();
    // 화면설계서 2판 상태표: 0곳을 "불러오는 중"으로 남기지 않는다(위에서 기다린 문장).
    // 자리가 없으면 시뮬레이션을 부르지 않는다 — 부르면 없는 자리로 값을 만들어 낸다.
    expect(api.count(/\/ai\/simulate-revenue$/)).toBe(0);
  });
});
