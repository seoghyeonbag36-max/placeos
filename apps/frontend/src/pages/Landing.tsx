/**
 * 로그인 전 첫 화면 — 창업자용 랜딩 (2026-10-08 · 2026-12-19 시안 페이지 그대로 다시 짰다).
 *
 * 왜 만들었나. 첫 화면이 로그인 벽이라, 인스타·광고로 온 사람이 이 서비스가 무엇인지 보기도 전에
 * 가입부터 요구받았다. 이 페이지가 그 앞에서 「무엇을 하고, 무엇을 못 하고, 가입하면 무엇을 받는지」를 말한다.
 *
 * 독자는 **창업자**다(2026-09-13 주요 고객 재정의 — 업종이 정해진 창업자 · 업종을 바꾸거나 상권을 옮기려는 사업자).
 * 2026-11-22: **건물주**가 PPPP 세 단계의 두 번째 사용자가 됐다(사용자 정의 → docs/decision-pppp-owner-founder-2026-11-22.md).
 *
 * 2026-12-19 사용자 지시 「(시안 페이지) 해당 페이지 그대로 PlaceOS 의 홈페이지 시작 화면을 수정해」 — 시안의 구성 · 배치 · 그림 ·
 * 계산기를 그대로 옮기고(pages/landing/*), PlaceOS 에 꼭 있어야 하는 것을 같은 모양으로 더했다: PPPP 질문(#how) · 건물주(#owners) ·
 * 「아직 못 하는 것」 · 머리의 고객센터 · 공지사항 · Q&A · 로그인(내 정보) · 「시작하기」(#/role) · 개인정보 처리방침.
 * 시안의 숫자 중 PlaceOS 자신을 말하는 것(범위 · 지표 수 · 데이터 연동 상태 · 예측 길이)은 사실로 고쳤고, 그림 속 숫자는 예시 데이터로 두고
 * 그렇다고 적었다 → docs/decision-landing-reference-page-2026-12-19.md
 *
 * 규칙 (어기면 거짓 광고가 된다)
 *   1. PlaceOS 를 말하는 숫자는 lib/landingFacts(서빙 거점 수) · landing/sources(적용한 출처 수) · lib/screenFlags(단계 수)에서만 가져온다.
 *      그림 · 계산기의 숫자는 예시라 그 영역에 data-example 을 달고 「예시」 「추정」을 함께 적는다. 장식 숫자(절 번호)는 data-deco + aria-hidden.
 *   2. 적지 않는 것: 공실 예측 정확도(LSTM 두 축은 확인 대기) · 업종 추천 적중률 · 고객 수·파일럿 실적 · 요금.
 *   3. 「못 하는 것」 절을 빼지 않는다. 시범 운영 단계에서 가장 믿을 만한 문장이 거기에 있다.
 *   4. 금지 표현: AI 기반 · 혁신적인 · 원스톱 · 올인원 · 차세대 · 최적의 · 완벽한 (pages/Landing.test.tsx 가 잠근다).
 *   5. PPPP 질문(#how · Plan 숨김 동안 셋) 절을 빼거나 접지 않는다 — 2026-10-21 PPPP 화면 보존 규칙(src/ppppScreens.test.tsx 가 잠근다).
 *
 * 이동은 해시다 — 앱 전체가 해시 라우팅이다(App.tsx). 「시작하기」는 입장 선택(`#/role` · 7판 2026-11-30 — 건물주 `#/owner` · 창업자 `#/start`),
 * 「상권 탐색 시작」은 지도 탐색(`#/explore` · 로그인 없이 열린다), 「로그인」은 `#login`(App 이 Home 을 낸다). 절 사이 이동(#service …)은
 * 쪽 앵커라 App 의 LANDING_HASHES 에 들어 있다(landing/anchors).
 *
 * 2026-12-11 사용자 지시 「구글, 네이버, 카카오로 로그인 했을때도 사진과 같은 화면이 나올 수 있도록 홈화면 설정 변경」 —
 * 로그인한 사람에게도 이 랜딩이 첫 화면이다(`signedIn` · App.tsx LANDING_HASHES). 화면은 그대로이고 계정 링크 둘만 바꾼다:
 * 머리의 「로그인」 → 「내 정보」(`#/me`) · 첫 화면의 「이미 계정이 있어요」 → 「이어서 하기」(이 브라우저의 역할이 건물주면 `#/owner`, 그 밖 `#/home`).
 */
import { useMemo, useState } from "react";
import { loadRole } from "@/lib/role";
import { SiteHeader } from "./landing/SiteHeader";
import { Hero } from "./landing/Hero";
import { ServiceIntro } from "./landing/ServiceIntro";
import { ExploreSection } from "./landing/ExploreSection";
import { CostSection } from "./landing/CostSection";
import { FeasibilitySection } from "./landing/FeasibilitySection";
import { DataSection } from "./landing/DataSection";
import { ProcessSection } from "./landing/ProcessSection";
import { PpppSection } from "./landing/PpppSection";
import { VISIBLE_TRACK_NAMES } from "./landing/ppppSteps";
import { OwnersSection } from "./landing/OwnersSection";
import { LimitsSection } from "./landing/LimitsSection";
import { CtaSection } from "./landing/CtaSection";
import { SiteFooter } from "./landing/SiteFooter";
import { COST_PRESETS, DEFAULT_FEASIBILITY, computeCost, computeFeasibility, type CostInputs, type FeasibilityInputs } from "./landing/calc";
import { useReveal } from "./landing/hooks";
import "./landing/landing.css";

export default function Landing({ signedIn = false }: { signedIn?: boolean }) {
  useReveal();
  // 로그인한 사람이 하던 곳 — 건물주(7판 역할 · 이 브라우저에만)는 건물주 첫 탭, 그 밖은 흐름 홈(「이어서」 카드가 마지막 화면을 안다)
  const resumeHref = loadRole() === "owner" ? "#/owner" : "#/home";
  // 비용 계산 결과(월 고정비 · 회수할 돈)가 사업성 검증으로 그대로 이어지도록 상태를 여기서 든다(시안 그대로)
  const [costInputs, setCostInputs] = useState<CostInputs>(COST_PRESETS[0].inputs);
  const [feasibilityInputs, setFeasibilityInputs] = useState<FeasibilityInputs>(DEFAULT_FEASIBILITY);
  const cost = useMemo(() => computeCost(costInputs), [costInputs]);
  const feasibility = useMemo(
    () => computeFeasibility(feasibilityInputs, cost.monthlyFixed, cost.investmentToRecover),
    [feasibilityInputs, cost.monthlyFixed, cost.investmentToRecover],
  );

  return (
    <div className="lh">
      <a href="#main" className="lh-btn lh-btn-ink lh-skip">본문으로 건너뛰기</a>
      <SiteHeader signedIn={signedIn} />
      <main id="main" tabIndex={-1} className="lh-main">
        <Hero signedIn={signedIn} resumeHref={resumeHref} trackNames={VISIBLE_TRACK_NAMES} />
        <ServiceIntro />
        <ExploreSection />
        <CostSection inputs={costInputs} onChange={setCostInputs} result={cost} />
        <FeasibilitySection inputs={feasibilityInputs} onChange={setFeasibilityInputs} result={feasibility} cost={cost} />
        <DataSection />
        <ProcessSection />
        <PpppSection />
        <OwnersSection />
        <LimitsSection />
        <CtaSection />
      </main>
      <SiteFooter />
    </div>
  );
}
