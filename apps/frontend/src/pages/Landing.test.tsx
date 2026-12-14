/**
 * 랜딩 — 거짓 광고 방지 그물 (2026-10-08). pages/Landing.tsx 머리말의 규칙 네 개를 코드로 잠근다.
 *
 * 인스타·광고로 온 사람이 가장 먼저 읽는 글이라, 낡은 숫자나 지키지 못할 약속이 한 줄만 남아도 그날부터 거짓 광고다.
 * 문장을 고치는 것은 막지 않는다 — 막는 것은 **숫자·약속·표현이 슬그머니 늘어나는 것**이다.
 *
 * 잡는 회귀:
 *   - 문장에 거점 수를 직접 적어 두고 lib/landingFacts 와 어긋나는 것(그 상수가 서빙 거점 수와 맞는지는 백엔드 테스트가 본다)
 *   - 정확도·% · 고객 수 · 요금 같은 근거 없는 숫자가 들어오는 것
 *   - 「아직 못 하는 것」 절이 빠지는 것(시범 운영 단계에서 가장 믿을 만한 문장이다)
 *   - 금지 표현(AI 기반 · 혁신적인 · 원스톱 · 올인원 · 차세대 · 최적의 · 완벽한)
 *   - CTA 가 가입·로그인 해시로 가지 않는 것, 처리방침 링크가 빠지는 것
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import Landing from "@/pages/Landing";
import Help from "@/pages/Help";
import { LANDING_HUBS, LANDING_REGION, LANDING_SHOT } from "@/lib/landingFacts";
import { PRIVACY_POLICY_PATH } from "@/lib/privacyPolicy";

const text = () => document.body.textContent ?? "";
beforeEach(() => { vi.spyOn(window, "scrollTo").mockImplementation(() => {}); });

describe("랜딩 — 말하는 것", () => {
  it("첫 화면에서 무엇을 하는 서비스인지와 시작하는 길을 말한다", () => {
    render(<Landing />);
    expect(screen.getByRole("heading", { level: 1, name: /어느 건물 몇 층이 비었는지/ })).toBeTruthy();
    // 5판(2026-10-13): 「시작하기」는 가입이 아니라 질문 흐름으로 간다 — 결과까지 가입 0번(화면설계서 5판 C5).
    // 7판(2026-11-30): 그 앞에 입장 선택(건물주 · 창업자)이 생겼다 — 도착지는 `#/role`이고 창업자를 고르면 같은 첫 질문(`#/start`)이다
    for (const a of screen.getAllByRole("link", { name: "시작하기" })) expect(a.getAttribute("href")).toBe("#/role");
    expect(screen.getByRole("link", { name: "로그인" }).getAttribute("href")).toBe("#login");
    expect(screen.getByRole("link", { name: "이미 계정이 있어요" }).getAttribute("href")).toBe("#login");
  });

  it("건물주는 첫 화면에서 건물주 소개로 가고, 그 절의 주 버튼이 올리기로 간다(11-28)", () => {
    render(<Landing />);
    expect(screen.getByRole("link", { name: "빈 자리 올리는 방법 보기" }).getAttribute("href")).toBe("#owners");
    expect(document.getElementById("owners")).toBeTruthy();
    expect(screen.getByRole("link", { name: "빈 자리 직접 올리기" }).getAttribute("href")).toBe("#/owner");
  });

  it("앱이 시작 카드에서 쓰는 세 가지 목적 문구를 그대로 쓴다(GOALS 가 단일 출처)", () => {
    render(<Landing />);
    expect(screen.getByText(/새로 창업 · 지금 상권에서 업종 바꾸기 · 같은 업종으로 상권 옮기기/)).toBeTruthy();
  });

  it("질문이 레일 순서(Platform → Page → Proposal)로 이어진다 — Plan 은 화면에서 숨겼다(2026-12-01 · lib/screenFlags)", () => {
    render(<Landing />);
    // 숨김을 허용하는 { hidden: true } 는 붙이지 않는다(10-17 절을 접으며 붙었고 10-21 에 걷었다). 접힘 자체는 src/ppppScreens.test.tsx 가 본다
    const steps = within(document.getElementById("how")!).getAllByRole("listitem");
    expect(steps.map((li) => li.getAttribute("data-track"))).toEqual(["platform", "page", "proposal"]);
    expect(steps.map((li) => li.querySelector(".lp-step-name")?.textContent)).toEqual(["1. Platform", "2. Page", "3. Proposal"]);
    expect(screen.getByRole("heading", { name: /세 가지 질문이 한/ })).toBeTruthy();
    // 숨긴 화면을 말하지 않는다 — 「계산해 보는 순서」 · Plan 이름
    expect(document.getElementById("how")!.textContent).not.toMatch(/\bPlan\b|계산해 보는/);
  });

  it("「아직 못 하는 것」 절이 있고, 공실 예측을 약속하지 않는다", () => {
    render(<Landing />);
    expect(screen.getByRole("heading", { name: "아직 못 하는 것" })).toBeTruthy();
    expect(text()).toContain("앞날을 맞힌다는 약속은 하지 않습니다");
  });


});

describe("랜딩 — 말하지 않는 것", () => {
  it("숫자는 거점 수와 출처 있는 층 그림 값뿐이다 — 정확도·고객 수·요금 같은 근거 없는 숫자가 없다", () => {
    render(<Landing />);
    // 단계 번호(1~4)와 거점 수 말고는 숫자가 없어야 한다. 새 숫자를 쓰려면 lib/landingFacts 에 출처와 함께 두고 여기 허용한다.
    const digits = (text().match(/\d[\d,.]*/g) ?? []).map((d) => d.replace(/[.,]$/, ""));
    // 2026-12-14: 첫 화면 층 그림이 PNG 에서 글자로 바뀌어 그 값(월세 추정 · 평당 · 5층 건물)이 들어왔다 — 출처는 LANDING_SHOT 머리말
    const allowed = new Set([String(LANDING_HUBS), "1", "2", "3", "4",
      String(LANDING_SHOT.monthlyRentManwon), String(LANDING_SHOT.rentPerPyeongManwon), String(LANDING_SHOT.floors)]);
    expect(digits.filter((d) => !allowed.has(d))).toEqual([]);
    expect(text()).toContain(`${LANDING_REGION} ${LANDING_HUBS}개 상권`);
  });

  it("퍼센트·정확도·적중률을 쓰지 않는다(LSTM 두 축은 확인 대기, 업종 추천은 기준선 대비 +3.4%p 일 뿐이다)", () => {
    render(<Landing />);
    expect(text()).not.toMatch(/%|정확도|적중|맞힐 확률/);
  });

  it("금지 표현을 쓰지 않는다", () => {
    render(<Landing />);
    for (const word of ["AI 기반", "혁신적인", "원스톱", "올인원", "차세대", "최적의", "완벽한"]) {
      expect(text(), word).not.toContain(word);
    }
  });

  it("요금을 확정해 말하지 않는다 — 시범 운영 중 결제 없음까지만", () => {
    render(<Help />);
    expect(text()).not.toMatch(/원\/월|월\s*\d|무료 체험|평생 무료/);
    expect(text()).toContain("정해지기 전에는 결제를 요구하지 않습니다");
  });
});

describe("랜딩 — 법·접근성 최소선", () => {
  it("처리방침과 문의 링크가 있다(구글 OAuth 앱 게시 요건)", () => {
    render(<Landing />);
    const policy = screen.getAllByRole("link", { name: "개인정보 처리방침" });
    expect(policy.length).toBeGreaterThanOrEqual(1);
    for (const a of policy) expect(a.getAttribute("href")).toBe(PRIVACY_POLICY_PATH);
    expect(screen.getByRole("link", { name: "문의" }).getAttribute("href")).toMatch(/^mailto:/);
  });

  it("제품 화면에 대체 텍스트와 설명이 있고, 문서 구조(header·main·footer)가 선다", () => {
    render(<Landing />);
    // 11-28: 일러스트 대신 실제 화면(빈 자리 상세의 층 그림)이다. 월세가 추정이라는 말이 그림 곁에 늘 붙어 있어야 한다
    // 2026-12-14: PNG 대신 빈 자리 상세의 부품으로 그린다 — 그림 전체가 이름(aria-label)을 가진 img 하나다(안의 층 쌓기도 img 라 이름으로 고른다)
    const shot = screen.getByRole("img", { name: /1층·3층·4층이 비어 있고/ });
    expect(shot.getAttribute("aria-label")).toMatch(/호가가 아닌 추정/);
    // 그림 곁의 추정 안내는 글자로 늘 보인다(예전엔 PNG 속 그림 글자였다)
    expect(within(shot).getByText(/호가가 아닌 추정이에요/)).toBeTruthy();
    // 떠 있는 「의견 보내기」가 이 안내를 덮지 않게 비켜 달라는 표시(VisitorFeedback 이 읽는다)
    expect(shot.closest("[data-keep-clear]")).toBeTruthy();
    expect(screen.getByText(/실제 화면입니다\. 건물 정보는 가렸고, 월세는 호가가 아닌 추정입니다/)).toBeTruthy();
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("main")).toBeTruthy();
    expect(screen.getByRole("contentinfo")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});
